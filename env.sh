# no GPU here: software GL + the preinstalled Chromium (Remotion's own browser host is blocked)
export REMOTION_GL=swangle
export REMOTION_BROWSER=/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell
export PY=$HOME/.claude/skills/reverse-video/.venv/bin/python
export S=$HOME/.claude/skills/reverse-video/scripts
export HF_HUB_DISABLE_XET=1
