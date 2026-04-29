const { Pool } = require("pg");

const pool = new Pool({
  connectionString: "fwlibaadpssdgqfufvny",
  ssl: {
    rejectUnauthorized: false
  }
});

module.exports = pool;