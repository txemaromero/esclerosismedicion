// Runs once, on first start of an empty data volume (official mongo image, mongosh).
// Creates the application user with readWrite on the application database only,
// so the backend never connects as root.
'use strict';

const dbName = process.env.MONGO_INITDB_DATABASE || 'esclerosismedicion';
const appUser = process.env.MONGO_APP_USERNAME;
const appPassword = process.env.MONGO_APP_PASSWORD;

if (!appUser || !appPassword) {
  throw new Error('MONGO_APP_USERNAME and MONGO_APP_PASSWORD must be set');
}

db.getSiblingDB(dbName).createUser({
  user: appUser,
  pwd: appPassword,
  roles: [{ role: 'readWrite', db: dbName }],
});
