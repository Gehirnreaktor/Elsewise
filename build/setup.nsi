; VERSION kommt aus package.json, siehe tools/package.mjs
Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
Name "Elsewise"
OutFile "../release/Elsewise-${VERSION}-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Elsewise"
SetCompressor /SOLID zlib
ShowInstDetails nevershow
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Elsewise"
VIAddVersionKey "FileDescription" "Elsewise Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "ProteusFR and the Basalt Studio contributors"
!define MUI_ICON "..\.cache\mark.ico"
!define MUI_UNICON "..\.cache\mark.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install Elsewise"
!define MUI_WELCOMEPAGE_TEXT "Run Basalt language models on your PC. Setup installs the desktop app for your Windows account. Close any running copy before continuing.$\r$\n$\r$\nYou need an NVIDIA Blackwell GPU (compute capability 12.0) and driver 580 or newer. The first run downloads the engine and its dependencies. Choose or import a model separately."
!define MUI_WELCOMEPAGE_BUTTON "Install"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Elsewise.exe"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This removes the desktop application. Your model files, chats and engine data will remain on this computer."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Elsewise requires 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Elsewise"
Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "..\.cache\windows\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Elsewise.lnk" "$INSTDIR\Elsewise.exe"
  CreateShortcut "$DESKTOP\Elsewise.lnk" "$INSTDIR\Elsewise.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Elsewise"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\Elsewise.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Elsewise.lnk"
  Delete "$DESKTOP\Elsewise.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  !ifdef NSIS_WIN32_MAKENSIS
    !include "..\.cache\uninstall.nsh"
  !else
    !include "../.cache/uninstall.nsh"
  !endif
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
