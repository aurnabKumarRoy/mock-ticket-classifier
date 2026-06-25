'use strict';

const path = require('path');
const Datastore = require('nedb-promises');

const dbPath = process.env.DB_PATH || path.resolve(__dirname, '..', 'data', 'tickets.db');
const datastore = Datastore.create({ filename: dbPath, autoload: true });

module.exports = datastore;
