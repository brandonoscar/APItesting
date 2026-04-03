#!/usr/bin/env bash
set -e

PORT=3001
DATA_FILE="./helixis-mock-api.json"
PID_FILE=".mockoon.pid"

echo "=== Helixis Mock API Server ==="

# Check dependencies
if ! command -v mockoon-cli &>/dev/null; then
  echo "Installing @mockoon/cli..."
  npm install -g @mockoon/cli
fi

# Kill any existing instance
if [ -f "$PID_FILE" ]; then
  OLD_PID=$(cat "$PID_FILE")
  if kill -0 "$OLD_PID" 2>/dev/null; then
    echo "Stopping previous Mockoon instance (PID $OLD_PID)..."
    kill "$OLD_PID" 2>/dev/null || true
    sleep 1
  fi
  rm -f "$PID_FILE"
fi

# Also kill anything already on the port
if lsof -ti:$PORT &>/dev/null; then
  echo "Killing process on port $PORT..."
  kill $(lsof -ti:$PORT) 2>/dev/null || true
  sleep 1
fi

# Start Mockoon in background
echo "Starting Mockoon on port $PORT..."
mockoon-cli start --data "$DATA_FILE" --port $PORT &
MOCKOON_PID=$!
echo "$MOCKOON_PID" > "$PID_FILE"

# Wait for server to be ready
echo "Waiting for server..."
MAX_RETRIES=30
RETRY=0
while [ $RETRY -lt $MAX_RETRIES ]; do
  if curl -s -o /dev/null -w "%{http_code}" "http://localhost:$PORT/api/auth/logout" -X POST 2>/dev/null | grep -q "200"; then
    echo "Server is ready on http://localhost:$PORT"
    break
  fi
  RETRY=$((RETRY + 1))
  sleep 1
done

if [ $RETRY -eq $MAX_RETRIES ]; then
  echo "ERROR: Server failed to start within ${MAX_RETRIES}s"
  kill "$MOCKOON_PID" 2>/dev/null || true
  rm -f "$PID_FILE"
  exit 1
fi

# Run tests
echo ""
echo "Running tests..."
node test-helixis-api.js
TEST_EXIT=$?

# Cleanup
echo ""
echo "Stopping Mockoon (PID $MOCKOON_PID)..."
kill "$MOCKOON_PID" 2>/dev/null || true
rm -f "$PID_FILE"

exit $TEST_EXIT
