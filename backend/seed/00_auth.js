require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool   = require('../src/config/db');

const run = async () => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    console.log('Insertando roles...');

    await client.query(`
      INSERT INTO roles (role_id, name, description) VALUES
        (gen_random_uuid(), 'ADMIN',    'Acceso total al sistema'),
        (gen_random_uuid(), 'MANAGER',  'Gestion de inventario y reportes'),
        (gen_random_uuid(), 'OPERATOR', 'Registro de movimientos'),
        (gen_random_uuid(), 'VIEWER',   'Solo lectura')
      ON CONFLICT (name) DO NOTHING
    `);

    console.log('Roles insertados');
    console.log('Insertando usuario admin...');

    const roleResult = await client.query(
      `SELECT role_id FROM roles WHERE name = 'ADMIN'`
    );
    const adminRoleId = roleResult.rows[0].role_id;

    const passwordHash = await bcrypt.hash('admin123', 12);

    await client.query(`
      INSERT INTO users (
        user_id,
        role_id,
        email,
        password_hash,
        first_name,
        last_name,
        is_active
      ) VALUES (
        gen_random_uuid(),
        $1,
        'admin@inventory.com',
        $2,
        'Admin',
        'Sistema',
        true
      )
      ON CONFLICT (email) DO NOTHING
    `, [adminRoleId, passwordHash]);

    await client.query('COMMIT');

    console.log('   Usuario admin creado');
    console.log('');
    console.log('   Credenciales de prueba:');
    console.log('   Email:    admin@inventory.com');
    console.log('   Password: admin123');
    console.log('');
    console.log('   Credenciales para Postman/Thunder Client:');
    console.log('   POST http://localhost:3000/api/auth/login');
    console.log('   Body: { "email": "admin@inventory.com", "password": "admin123" }');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error en el seed:', err.message);
  } finally {
    client.release();
    await pool.end();
  }
};

run();