package fyraxbase

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

// ListAIModelDeployments queries GET /api/v1/resources/ai-model-deployments using the closed
// selector query contract and returns authorized model deployments plus R7 governance metadata
// (supplyScope, ownerScope, billingClass, allowPersonalByok).
func (c *Client) ListAIModelDeployments(ctx context.Context, bearerToken string, query AIModelDeploymentsQuery) (*AIModelDeploymentsResponse, error) {
	token := strings.TrimSpace(bearerToken)
	if token == "" {
		return nil, ErrMissingBearerToken
	}
	ws := strings.TrimSpace(query.Workspace)
	if ws == "" {
		return nil, fmt.Errorf("%w: Workspace is required", ErrInvalidConfig)
	}
	q := url.Values{}
	q.Set("workspace", ws)
	if dk := strings.TrimSpace(query.DeclarationKey); dk != "" {
		q.Set("declarationKey", dk)
	}
	if mk := strings.TrimSpace(query.ModuleKey); mk != "" {
		q.Set("moduleKey", mk)
	}
	if pk := strings.TrimSpace(query.PermissionKey); pk != "" {
		q.Set("permissionKey", pk)
	}

	req, err := c.newRequest(ctx, http.MethodGet, "/api/v1/resources/ai-model-deployments?"+q.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	if corr := strings.TrimSpace(query.CorrelationID); corr != "" {
		req.Header.Set("X-Correlation-ID", corr)
	}
	var out AIModelDeploymentsResponse
	if err := c.doJSON(req, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

// StreamAIInference starts an F2 SSE streaming inference call against
// POST /api/v1/resources/ai-model-inference:stream.
//
// An Idempotency-Key UUIDv4 is automatically generated when input.IdempotencyKey is empty.
// Callers must call stream.Close() when done (typically via defer).
func (c *Client) StreamAIInference(ctx context.Context, bearerToken string, input AIModelInferenceRequest) (*AIStream, error) {
	token := strings.TrimSpace(bearerToken)
	if token == "" {
		return nil, ErrMissingBearerToken
	}
	idempotencyKey := strings.TrimSpace(input.IdempotencyKey)
	if idempotencyKey == "" {
		generated, err := generateUUIDv4()
		if err != nil {
			return nil, fmt.Errorf("fyraxbase: generate idempotency key: %w", err)
		}
		idempotencyKey = generated
	}

	body, err := json.Marshal(input)
	if err != nil {
		return nil, err
	}
	req, err := c.newRequest(ctx, http.MethodPost, "/api/v1/resources/ai-model-inference:stream", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	req.Header.Set("Idempotency-Key", idempotencyKey)
	if corr := strings.TrimSpace(input.CorrelationID); corr != "" {
		req.Header.Set("X-Correlation-ID", corr)
	}

	resp, err := c.streamHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		defer resp.Body.Close()
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxJSONResponseBytes))
		return nil, parseAPIError(resp.StatusCode, resp.Status, raw)
	}
	return NewAIStream(ctx, resp.Body), nil
}

// AIStream iterates over typed SSE events emitted by the Fyraxbase F2 AI Gateway.
// Lifecycle: accepted -> delta* -> completed | failed. Comment lines (e.g. `: keepalive`)
// are transparently skipped per the SSE specification.
type AIStream struct {
	ctx    context.Context
	closer io.Closer
	reader *bufio.Reader

	current AIStreamEvent
	err     error
	done    bool
}

// NewAIStream wraps any SSE ReadCloser (useful for testing or custom transports).
func NewAIStream(ctx context.Context, body io.ReadCloser) *AIStream {
	if ctx == nil {
		ctx = context.Background()
	}
	return &AIStream{
		ctx:    ctx,
		closer: body,
		reader: bufio.NewReaderSize(body, 32*1024),
	}
}

// Next advances the stream to the next typed AIStreamEvent.
// Returns false on clean EOF, [DONE], context cancellation, or parse/IO error; inspect Err() afterward.
func (s *AIStream) Next() bool {
	if s == nil || s.done {
		return false
	}

	var eventName string
	var dataLines []string

	flush := func() (AIStreamEvent, bool, error) {
		if len(dataLines) == 0 {
			eventName = ""
			return AIStreamEvent{}, false, nil
		}
		raw := strings.TrimSpace(strings.Join(dataLines, "\n"))
		name := eventName
		eventName = ""
		dataLines = dataLines[:0]

		if raw == "" || raw == "[DONE]" {
			return AIStreamEvent{}, false, nil
		}
		var evt AIStreamEvent
		if err := json.Unmarshal([]byte(raw), &evt); err != nil {
			return AIStreamEvent{}, false, fmt.Errorf("fyraxbase: decode SSE event %q: %w", name, err)
		}
		if evt.Type == "" && name != "" {
			evt.Type = name
		}
		return evt, true, nil
	}

	for {
		if err := s.ctx.Err(); err != nil {
			s.err = err
			s.done = true
			return false
		}

		line, readErr := s.reader.ReadString('\n')
		if readErr != nil && !errors.Is(readErr, io.EOF) {
			if ctxErr := s.ctx.Err(); ctxErr != nil {
				s.err = ctxErr
			} else {
				s.err = readErr
			}
			s.done = true
			return false
		}

		if line != "" {
			line = strings.TrimSuffix(line, "\n")
			line = strings.TrimSuffix(line, "\r")

			if line == "" {
				evt, ok, err := flush()
				if err != nil {
					s.err = err
					s.done = true
					return false
				}
				if ok {
					s.current = evt
					return true
				}
			} else if !strings.HasPrefix(line, ":") {
				// Ignore SSE comment frames such as ": keepalive".
				field, val, hasColon := strings.Cut(line, ":")
				if hasColon && strings.HasPrefix(val, " ") {
					val = val[1:]
				}
				switch field {
				case "event":
					eventName = val
				case "data":
					dataLines = append(dataLines, val)
				}
			}
		}

		if errors.Is(readErr, io.EOF) {
			s.done = true
			evt, ok, err := flush()
			if err != nil {
				s.err = err
				return false
			}
			if ok {
				s.current = evt
				return true
			}
			return false
		}
	}
}

// Event returns the most recently decoded AIStreamEvent after a true return from Next().
func (s *AIStream) Event() AIStreamEvent {
	if s == nil {
		return AIStreamEvent{}
	}
	return s.current
}

// Err returns the first non-EOF error encountered while iterating the stream.
func (s *AIStream) Err() error {
	if s == nil {
		return nil
	}
	return s.err
}

// Close releases the underlying HTTP response body.
func (s *AIStream) Close() error {
	if s == nil {
		return nil
	}
	s.done = true
	if s.closer != nil {
		return s.closer.Close()
	}
	return nil
}
