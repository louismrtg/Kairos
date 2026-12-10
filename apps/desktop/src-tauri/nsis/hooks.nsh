!macro NSIS_HOOK_PREINSTALL
  ; Close any running tray instance of Kairos before upgrading files in place
  nsExec::ExecToLog 'taskkill /F /IM kairos-desktop.exe /T'
  Sleep 800
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::ExecToLog 'taskkill /F /IM kairos-desktop.exe /T'
  Sleep 800
!macroend
