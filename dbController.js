import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const seller_table = process.env.TABLE_NAME; // Table to make SQL query

// Create new client
const db = new pg.Client({
	user: PGUSER,
	host: PGHOST,
	database: PGDATABASE,
	password: PGPASSWORD,
	port: PGPORT,
});

// Connect to db
db.connect(async (err) => {
	if (err) {
		console.error('Connection error:', err.stack);
	} else {
		console.log('Connected to DB:', process.env.PGDATABASE);
	}
});

class Sellers {
	// Connect if db didn't connect
	static async connect() {
		if (!db._connected) {
			await db.connect();
		}
	}

	// Getting first element where is_acitve is null
	static async getNullStatusSeller() {
		try {
			const result = await db.query(`
				SELECT id AS seller_id, wb_link FROM ${seller_table}
				WHERE is_active IS NULL
				LIMIT 1
			`);
	
			return {
				seller_id: result.rows[0].seller_id || null,
				wb_link: result.rows[0].wb_link || null
			}; // Return null if there is no records
		} catch (error) {
			console.log('Error while getting seller by id: ', error);
			return {
				seller_id: null,
				wb_link: null
			}; 
		}
	}

	// Update seller status by seller_id
	static async updateSellerData(seller_id, status, category){
		try {
			const result = await db.query(`
				UPDATE ${seller_table}
				SET is_active = $1
					category = $2
				WHERE id = $3
			`, [status, category, seller_id]);

			return result.rowCount > 0; // Return true or false
		} catch (error) {
			console.log('Error while updating seller status: ', error);
			return false;
		}
	}

}

export default Sellers;