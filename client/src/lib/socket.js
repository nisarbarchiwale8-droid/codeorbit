import { io } from 'socket.io-client';
import { api } from './api.js';

// Owns the single socket connection for the app — no page constructs its own.
let socket = null;

export function getSocket(token) {
  if (socket) {
    socket.auth = { token };
    return socket;
  }
  // Empty string means "same origin" — pass undefined so socket.io-client
  // connects to window.location instead of trying to parse '' as a URL.
  socket = io(api.base || undefined, {
    auth: { token },
    autoConnect: false,
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000
  });
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
