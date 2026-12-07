# FyraX SDK Dual-Remote Sync & Release Workflow

`fyrax-sdk` (`FyraX SDK`) maintains mirrored public releases on both:
- **GitLab (`origin`)**: `https://git.bimcc.com/fyraopen/fyrax-sdk.git`
- **GitHub (`github`)**: `https://github.com/bimcc/fyrax-sdk.git`

## Updating from FyraBase (`fyraxbase` repository, Maintainers)

```bash
# 1. From fyraxbase mainline after passing gate:go, gate:openapi, gate:web:
node scripts/sync-public-sdk.mjs --target ../fyrax-sdk

# 2. Verify all public SDKs, examples, plugin kit & zero-secret guard:
cd ../fyrax-sdk
node scripts/verify-all.mjs

# 3. Commit and push to BOTH remotes + matching semver tags:
git push origin main --tags
git push github main --tags
```

> Go submodules under `sdks/go` use tag prefix `sdks/go/vX.Y.Z` so `go get github.com/bimcc/fyrax-sdk/sdks/go@vX.Y.Z` resolves cleanly without auth tokens.
