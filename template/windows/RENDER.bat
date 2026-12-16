@echo off
setlocal EnableExtensions
rem ===== Almost History: one-click render, SOFTWARE GL ONLY (the graphics card is never used). Double-click me. =====
rem __ID__ = story id, __COMP__ = Remotion composition, __FILM__ = film folder (filled in by scripts/pipeline/make_winpack.py)
cd /d "%~dp0"
set "ID=__ID__"
set "COMP=__COMP__"
set "FILM=__FILM__"
set "LOG=%~dp0render.log"
echo ==== RENDER started %DATE% %TIME% ==== > "%LOG%"
echo.
echo  Almost History: rendering "%ID%" at 1080x1920 with the CPU only (no GPU). Log: render.log
echo  It can take an hour or more. You can close the window and double-click RENDER.bat again: it continues where it stopped.
echo.

rem ---------- 1. Node 18-24 (a private Node 22 is downloaded into .node if the installed one is missing or too new) ----------
call :checknode
if errorlevel 1 (
  echo [1/4] Node.js 18-24 not found. Downloading a private Node 22 into this folder...
  if not exist ".node\node.exe" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; $v='v22.12.0'; $a=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64'){'arm64'}else{'x64'}; Invoke-WebRequest -UseBasicParsing -Uri ('https://nodejs.org/dist/'+$v+'/node-'+$v+'-win-'+$a+'.zip') -OutFile 'node22.zip'; Expand-Archive -Force node22.zip -DestinationPath '.nodetmp'; if(Test-Path .node){Remove-Item -Recurse -Force .node}; Move-Item (Get-ChildItem .nodetmp)[0].FullName .node; Remove-Item -Recurse -Force .nodetmp; Remove-Item node22.zip" >> "%LOG%" 2>&1
  )
  if not exist ".node\node.exe" (
    echo  ERROR: could not download Node 22. Install Node.js 22 LTS from https://nodejs.org then double-click RENDER.bat again.
    goto :fail
  )
  set "PATH=%~dp0.node;%PATH%"
  call :checknode
  if errorlevel 1 ( echo  ERROR: the private Node 22 does not start. & goto :fail )
)
for /f "delims=" %%v in ('node -v') do set "NODEV=%%v"
echo [1/4] Node %NODEV% OK
echo [1/4] node %NODEV% >> "%LOG%"

rem ---------- 2. packages ----------
if not exist "node_modules\remotion" (
  echo [2/4] Installing packages ^(npm ci, a few minutes the first time^)...
  call npm ci --no-audit --no-fund >> "%LOG%" 2>&1
  if errorlevel 1 (
    echo  npm ci failed, trying npm install once more...
    if exist node_modules rmdir /s /q node_modules
    call npm install --no-audit --no-fund >> "%LOG%" 2>&1
  )
  if not exist "node_modules\remotion" (
    echo  ERROR: installing packages failed. Last lines of the log:
    powershell -NoProfile -Command "Get-Content -Tail 15 -LiteralPath '%LOG%'"
    goto :fail
  )
) else (
  echo [2/4] Packages already installed
)

rem ---------- 3. render the picture: software GL, chunked and resumable, then the black-frame check ----------
rem SOFTWARE ONLY: REMOTION_GL=swangle is forced, REMOTION_BROWSER is cleared so Remotion uses its own browser.
set "REMOTION_GL=swangle"
set "REMOTION_BROWSER="
set "AH_PACKAGED=1"
set /a CONC=%NUMBER_OF_PROCESSORS%/2
if %CONC% lss 1 set CONC=1
if %CONC% gtr 4 set CONC=4
if not exist "out\%FILM%" mkdir "out\%FILM%"
echo [3/4] Rendering the picture ^(first run also downloads a browser; each finished chunk is kept^)...
echo [3/4] render >> "%LOG%"
call node scripts\pipeline\run.mjs render %ID% --ignore-qa --concurrency %CONC% >> "%LOG%" 2>&1
if errorlevel 1 (
  echo.
  echo  The render stopped. Double-click RENDER.bat again to continue. Last lines of the log:
  powershell -NoProfile -Command "Get-Content -Tail 15 -LiteralPath '%LOG%'"
  goto :fail
)
call node scripts\pipeline\run.mjs check %ID% >> "%LOG%" 2>&1
if errorlevel 1 (
  echo  Black frames were found in the picture. See render.log, delete the bad chunks in out\%FILM%\picture_parts and run again.
  goto :fail
)

rem ---------- 4. add the prebuilt sound (mix.wav) ----------
echo [4/4] Adding the sound...
if not exist "mix.wav" ( echo  ERROR: mix.wav is missing from this folder. & goto :fail )
call node scripts\pipeline\run.mjs mux %ID% >> "%LOG%" 2>&1
if errorlevel 1 ( echo  ERROR: adding the sound failed. Details: render.log & goto :fail )
copy /y "out\%FILM%\%ID%_final.mp4" "out\FINAL.mp4" >nul
echo.
echo  =====================================================
echo   DONE.  Your video:  %~dp0out\FINAL.mp4
echo  =====================================================
echo DONE >> "%LOG%"
echo.
pause
exit /b 0

:fail
echo FAILED >> "%LOG%"
echo.
echo  The render did NOT finish. Send render.log to whoever made this package.
echo.
pause
exit /b 1

:checknode
where node >nul 2>&1
if errorlevel 1 exit /b 1
node -e "var m=parseInt(process.versions.node);process.exit(m>=18&&m<=24?0:1)" >nul 2>&1
exit /b %errorlevel%
