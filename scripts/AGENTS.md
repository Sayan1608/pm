# Scripts guide

`start.sh` and `stop.sh` are the macOS/Linux Docker Compose scripts. `start.ps1` and `stop.ps1` are the Windows PowerShell equivalents. Each resolves the project root from its own location, so it can be called from another working directory. The start scripts build and launch the app in the background, waiting until its health check passes; stop scripts remove the app container and Compose network.

The app is available at `http://localhost:8000` while running. Docker Desktop or Docker Engine with Docker Compose is required.
