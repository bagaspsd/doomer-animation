ALMOST HISTORY: render this video on your Windows PC (CPU only)
================================================================

1. Unzip this folder anywhere (a path with spaces is fine).
2. Double-click RENDER.bat.
3. Wait. The first run installs Node.js (only if you do not have version 18-24) and the packages, then renders the
   video with the CPU only: your graphics card is never used. Expect one hour or more for a 60-second Short.
   You can close the window at any time: double-click RENDER.bat again and it continues from the last finished chunk.
4. When the window says DONE, your video is   out\FINAL.mp4   (1080x1920, with sound).

If something fails the window says what, and render.log has the details. Send render.log back.

Needs: Windows 10/11, an internet connection for the first run, about 3 GB free disk, 8 GB RAM.
Nothing here changes your system except installing Node.js into this folder (never system-wide).
Do not move RENDER.bat out of this folder.
