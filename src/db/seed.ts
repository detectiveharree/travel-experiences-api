import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { pool } from './pool';
import { logger } from '../utils/logger';

async function seed(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const adminId = uuidv4();
    const providerId = uuidv4();
    const passwordHash = await bcrypt.hash('Password123!', 12);

    await client.query(
      `INSERT INTO users (id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [adminId, 'admin@amadeus-demo.com', passwordHash, 'Admin User', 'admin']
    );

    await client.query(
      `INSERT INTO users (id, email, password_hash, name, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [providerId, 'provider@amadeus-demo.com', passwordHash, 'Experience Provider', 'provider']
    );

    const experiences = [
      {
        id: uuidv4(),
        title: 'Flamenco Evening in Seville',
        description: 'Authentic flamenco performance with tapas and local wine in the heart of Seville.',
        destination: 'Seville, Spain',
        category: 'culture',
        price: 89.99,
        duration_minutes: 180,
        max_participants: 20,
        created_by: providerId,
      },
      {
        id: uuidv4(),
        title: 'Sunrise Hot Air Balloon over Cappadocia',
        description: 'Float above the fairy chimneys of Cappadocia at dawn with champagne breakfast.',
        destination: 'Göreme, Turkey',
        category: 'adventure',
        price: 249.00,
        duration_minutes: 240,
        max_participants: 16,
        created_by: providerId,
      },
      {
        id: uuidv4(),
        title: 'Private Amalfi Coast Boat Tour',
        description: 'Explore hidden coves and coastal villages aboard a private motorboat.',
        destination: 'Positano, Italy',
        category: 'leisure',
        price: 349.50,
        duration_minutes: 360,
        max_participants: 8,
        created_by: providerId,
      },
      {
        id: uuidv4(),
        title: 'Tokyo Street Food Night Walk',
        description: 'Guided evening tour through Shibuya and Shinjuku sampling ramen, yakitori, and more.',
        destination: 'Tokyo, Japan',
        category: 'food',
        price: 65.00,
        duration_minutes: 150,
        max_participants: 12,
        created_by: providerId,
      },
    ];

    for (const exp of experiences) {
      await client.query(
        `INSERT INTO experiences (id, title, description, destination, category, price, duration_minutes, max_participants, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT DO NOTHING`,
        [exp.id, exp.title, exp.description, exp.destination, exp.category, exp.price, exp.duration_minutes, exp.max_participants, exp.created_by]
      );
    }

    await client.query('COMMIT');
    logger.info('Seed data inserted successfully');
  } catch (err) {
    await client.query('ROLLBACK');
    logger.error('Seed failed', { error: (err as Error).message });
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  logger.error('Fatal seed error', { error: err.message });
  process.exit(1);
});
