const { Server } = require('socket.io');

let io = null;

function initSocket(httpServer, corsOrigin) {
  io = new Server(httpServer, {
    cors: { origin: corsOrigin },
  });

  io.on('connection', (socket) => {
    socket.emit('connected', { message: 'Connected to CampusWatch live feed' });
  });

  return io;
}

function emit(event, payload) {
  if (io) {
    io.emit(event, payload);
  }
}

module.exports = { initSocket, emit, getIO: () => io };
