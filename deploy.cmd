@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ============================================
echo   نشر موقع muhadara على GitHub Pages
echo ============================================
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo Git غير مثبت. جاري تثبيته عبر winget...
  winget install --id Git.Git -e --source winget --accept-source-agreements --accept-package-agreements
  echo.
  echo تم التثبيت. أغلق هذه النافذة، افتح CMD جديداً، ثم شغّل deploy.cmd مرة ثانية.
  pause
  exit /b 1
)

set /p REPO_URL=الصق رابط المستودع الفارغ على GitHub (https://github.com/USER/REPO.git): 
if "%REPO_URL%"=="" (
  echo لم تدخل رابطاً. ألغيت العملية.
  pause
  exit /b 1
)

echo.
echo [1/5] تجهيز Git...
git config user.name "Muhadara Deploy" >nul 2>&1
git config user.email "deploy@muhadara.local" >nul 2>&1
git config --global credential.helper manager >nul 2>&1

if not exist ".git" (
  git init -b main
) else (
  git branch -M main
)

git remote remove origin >nul 2>nul
git remote add origin "%REPO_URL%"

echo [2/5] تثبيت الحزم...
call npm.cmd ci
if errorlevel 1 goto fail

echo [3/5] بناء الموقع...
call npm.cmd run build
if errorlevel 1 goto fail

if not exist "dist\index.html" (
  echo لم يتم إنتاج dist\index.html
  goto fail
)

echo [4/5] حفظ التغييرات...
git add -A
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Publish Muhadara to GitHub Pages"
  if errorlevel 1 goto fail
) else (
  echo لا توجد تغييرات جديدة للإرسال.
)

echo [5/5] الدفع إلى GitHub...
git push -u origin main
if errorlevel 1 goto fail

echo.
echo تم الدفع بنجاح.
echo اذهب إلى إعدادات المستودع ^> Pages ^> Build and deployment ^> GitHub Actions.
echo الرابط سيكون مثل: https://USER.github.io/REPO/
echo عند أول دفع قد يطلب Git تسجيل الدخول إلى GitHub عبر المتصفح.
pause
exit /b 0

:fail
echo.
echo فشل النشر. راجع الرسائل السابقة ثم أعد المحاولة.
pause
exit /b 1
