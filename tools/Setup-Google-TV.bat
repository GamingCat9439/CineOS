@echo off
setlocal
set "SDK=%ANDROID_HOME%"
if not defined SDK set "SDK=%ANDROID_SDK_ROOT%"
if not defined SDK set "SDK=%LOCALAPPDATA%\Android\Sdk"
if not "%~1"=="" set "SDK=%~1"
set "ANDROID_HOME=%SDK%"
set "ANDROID_SDK_ROOT=%SDK%"
set "TOOLS=%SDK%\cmdline-tools\latest\bin"
if not exist "%TOOLS%\sdkmanager.bat" goto missing
if not exist "%TOOLS%\avdmanager.bat" goto missing
if not defined JAVA_HOME if exist "%ProgramFiles%\Android\Android Studio\jbr\bin\java.exe" set "JAVA_HOME=%ProgramFiles%\Android\Android Studio\jbr"
if exist "%SDK%\emulator\emulator.exe" if exist "%SDK%\platform-tools\adb.exe" (
  "%SDK%\emulator\emulator.exe" -list-avds | findstr /x /c:"CineOS_TV" >nul
  if not errorlevel 1 goto done
)
echo CineOS Google TV setup for Windows x64
echo SDK location "%SDK%"
echo This installs Google SDK packages and creates CineOS_TV. Allow several GB of space.
echo Review Google's licenses when prompted. Existing virtual devices are kept.
choice /C YN /M "Download the emulator, platform tools and Google TV image"
if errorlevel 2 exit /b 0
set "IMAGE=system-images;android-36;google-tv;x86_64"
call "%TOOLS%\sdkmanager.bat" "--sdk_root=%SDK%" "platform-tools" "emulator" "%IMAGE%"
if errorlevel 1 goto failed
"%SDK%\emulator\emulator.exe" -list-avds | findstr /x /c:"CineOS_TV" >nul
if not errorlevel 1 goto done
call "%TOOLS%\avdmanager.bat" create avd --name CineOS_TV --package "%IMAGE%" --device "tv_1080p"
if errorlevel 1 goto failed
:done
"%SDK%\emulator\emulator.exe" -accel-check
echo Open CineOS - Apps - Google TV and select CineOS_TV. If acceleration failed, check Windows Hypervisor Platform.
pause
exit /b 0
:missing
echo Install Android Studio and Android SDK Command-line Tools ^(latest^) in SDK Manager first.
echo For a custom SDK location, run this script with the quoted SDK folder as its first argument.
pause
exit /b 1
:failed
echo Setup could not finish. Check the message above. You can also create a Google TV device in Android Studio Device Manager.
pause
exit /b 1
