; FyraX-Desktop-Lite Reusable NSIS Silent-Update Auto-Relaunch Script
; Ensures silent auto-updates (`/S --force-run` / `--updated`) relaunch the installed
; desktop shell automatically after replacement completes on Windows.

!include "LogicLib.nsh"
!include "FileFunc.nsh"

!macro customInstall
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
!macroend

Function .onInstSuccess
  ${If} ${Silent}
    Push $0
    Push $1
    Push $2
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "--force-run" $1
    ${IfNot} ${Errors}
      StrCpy $2 "1"
    ${Else}
      ClearErrors
      ${GetOptions} $0 "--updated" $1
      ${IfNot} ${Errors}
        StrCpy $2 "1"
      ${Else}
        StrCpy $2 "0"
      ${EndIf}
    ${EndIf}
    ${If} $2 == "1"
      Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --updated'
    ${EndIf}
    Pop $2
    Pop $1
    Pop $0
  ${EndIf}
FunctionEnd
