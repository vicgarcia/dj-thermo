; included by electron-builder's nsis installer (electron-builder.yml nsis.include). the windows side
; of what CFBundleDocumentTypes with LSHandlerRank Alternate does on macOS: dj thermo is offered for
; JPEGs and folders without ever becoming the default JPEG viewer.
;
; - "Open with" lists it for .jpg and .jpeg (OpenWithProgids), which leaves the user's default alone
;   (electron-builder's own fileAssociations would claim the extension instead)
; - right-clicking a folder, inside a folder, or a drive (an SD card) offers "Open in dj thermo";
;   windows 11 shows these under "Show more options"
;
; SHCTX is the current user's or the machine's registry, whichever the user installed for. each
; launch hands its path to the running app (see src/main/index.ts, second-instance).

!include WinMessages.nsh

!define DJ_PROGID "dj-thermo.jpeg"
!define DJ_VERB "dj-thermo"

; the dj-thermo command's folder on the PATH (build/path.ps1), the user's or the machine's as the
; app was installed. a failure is only logged: the app works without it
!macro djPath ACTION
  StrCpy $1 "User"
  ${If} $installMode == "all"
    StrCpy $1 "Machine"
  ${EndIf}
  nsExec::ExecToLog 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\path.ps1" -Action ${ACTION} -Scope $1 -Folder "$INSTDIR\resources\bin"'
  Pop $1
  ; terminals opened from now on see the change without signing out
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend

!macro customInstall
  !insertmacro djPath add

  StrCpy $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}"

  WriteRegStr SHCTX "Software\Classes\${DJ_PROGID}" "" "JPEG image"
  WriteRegStr SHCTX "Software\Classes\${DJ_PROGID}\DefaultIcon" "" "$0,0"
  WriteRegStr SHCTX "Software\Classes\${DJ_PROGID}\shell\open\command" "" '"$0" "%1"'
  WriteRegStr SHCTX "Software\Classes\.jpg\OpenWithProgids" "${DJ_PROGID}" ""
  WriteRegStr SHCTX "Software\Classes\.jpeg\OpenWithProgids" "${DJ_PROGID}" ""

  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "${PRODUCT_NAME}"
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".jpg" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".jpeg" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$0" "%1"'

  ; %V is the folder; a drive's is "E:\", whose last backslash would escape the closing quote, so
  ; drives get "E:\." (the same folder)
  WriteRegStr SHCTX "Software\Classes\Directory\shell\${DJ_VERB}" "" "Open in ${PRODUCT_NAME}"
  WriteRegStr SHCTX "Software\Classes\Directory\shell\${DJ_VERB}" "Icon" "$0,0"
  WriteRegStr SHCTX "Software\Classes\Directory\shell\${DJ_VERB}\command" "" '"$0" "%V"'
  WriteRegStr SHCTX "Software\Classes\Directory\Background\shell\${DJ_VERB}" "" "Open in ${PRODUCT_NAME}"
  WriteRegStr SHCTX "Software\Classes\Directory\Background\shell\${DJ_VERB}" "Icon" "$0,0"
  WriteRegStr SHCTX "Software\Classes\Directory\Background\shell\${DJ_VERB}\command" "" '"$0" "%V"'
  WriteRegStr SHCTX "Software\Classes\Drive\shell\${DJ_VERB}" "" "Open in ${PRODUCT_NAME}"
  WriteRegStr SHCTX "Software\Classes\Drive\shell\${DJ_VERB}" "Icon" "$0,0"
  WriteRegStr SHCTX "Software\Classes\Drive\shell\${DJ_VERB}\command" "" '"$0" "%V."'

  ; SHCNE_ASSOCCHANGED: explorer picks the changes up without a restart
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  !insertmacro djPath remove

  DeleteRegKey SHCTX "Software\Classes\${DJ_PROGID}"
  DeleteRegValue SHCTX "Software\Classes\.jpg\OpenWithProgids" "${DJ_PROGID}"
  DeleteRegValue SHCTX "Software\Classes\.jpeg\OpenWithProgids" "${DJ_PROGID}"
  DeleteRegKey SHCTX "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  DeleteRegKey SHCTX "Software\Classes\Directory\shell\${DJ_VERB}"
  DeleteRegKey SHCTX "Software\Classes\Directory\Background\shell\${DJ_VERB}"
  DeleteRegKey SHCTX "Software\Classes\Drive\shell\${DJ_VERB}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
