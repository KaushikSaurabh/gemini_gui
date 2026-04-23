import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const DB_PATH = path.join(__dirname, 'geminicliui_auth.json');

// Initialize JSON database if it doesn't exist
const initializeDatabase = async () => {
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify({ users: [] }, null, 2));
  }
};

const readDb = () => {
  try {
    const data = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    return { users: [] };
  }
};

const writeDb = (data) => {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
};

// User database operations
const userDb = {
  hasUsers: () => {
    const db = readDb();
    return db.users.length > 0;
  },

  createUser: (username, passwordHash) => {
    const db = readDb();
    const newUser = {
      id: Date.now(),
      username,
      password_hash: passwordHash,
      is_active: 1,
      created_at: new Date().toISOString(),
      last_login: null
    };
    db.users.push(newUser);
    writeDb(db);
    return { id: newUser.id, username };
  },

  getUserByUsername: (username) => {
    const db = readDb();
    return db.users.find(u => u.username === username && u.is_active === 1);
  },

  updateLastLogin: (userId) => {
    const db = readDb();
    const user = db.users.find(u => u.id === userId);
    if (user) {
      user.last_login = new Date().toISOString();
      writeDb(db);
    }
  },

  getUserById: (userId) => {
    const db = readDb();
    const user = db.users.find(u => u.id === userId && u.is_active === 1);
    if (user) {
      const { password_hash, ...safeUser } = user;
      return safeUser;
    }
    return null;
  }
};

export {
  initializeDatabase,
  userDb
};
