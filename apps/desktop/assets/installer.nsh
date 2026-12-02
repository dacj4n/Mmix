; Mmix 安装向导扩展
;
; electron-builder 自带的辅助安装向导（oneClick=false）已经包含：
;   安装模式（当前用户 / 所有用户） → 安装位置 → 安装进度 → 完成页（可勾选运行 Mmix）
; 这里补一个「附加任务」页，让桌面快捷方式变成可选。
;
; 对应 package.json 里 nsis.createDesktopShortcut = false，
; 实际创建交给下面的 customInstall 宏（静默安装时默认创建）。
;
; 注意：本文件在 MUI2 之前被 include，所以页面函数必须写进宏里，等
; customPageAfterChangeDir 展开（MUI 已初始化）时再编译，否则 MUI_HEADER_TEXT 尚未定义。

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

!ifndef BUILD_UNINSTALLER
  Var MmixShortcutCheckbox
  Var MmixWantShortcut

  !macro customPageAfterChangeDir
    Page custom MmixShortcutPageCreate MmixShortcutPageLeave

    Function MmixShortcutPageCreate
      !insertmacro MUI_HEADER_TEXT "选择附加任务" "请选择安装程序需要完成的附加任务。"
      nsDialogs::Create 1018
      Pop $0
      ${If} $0 == error
        Abort
      ${EndIf}

      ${NSD_CreateCheckbox} 0 0 100% 12u "创建桌面快捷方式(&D)"
      Pop $MmixShortcutCheckbox
      ${NSD_Check} $MmixShortcutCheckbox

      ${NSD_CreateLabel} 0 20u 100% 24u "勾选后可以直接从桌面启动 Mmix。取消不影响安装，之后也可以手动创建快捷方式。"
      Pop $0

      nsDialogs::Show
    FunctionEnd

    Function MmixShortcutPageLeave
      ${NSD_GetState} $MmixShortcutCheckbox $MmixWantShortcut
    FunctionEnd
  !macroend

  !macro customInstall
    ${If} $MmixWantShortcut == ${BST_CHECKED}
    ${OrIf} ${Silent}
      CreateShortCut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
    ${EndIf}
  !macroend
!endif

!macro customUnInstall
  Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
!macroend
