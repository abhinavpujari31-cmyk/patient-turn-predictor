const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// 1. Initialize SQLite Database File
const dbPath = process.env.SQLITE_DB_PATH || path.resolve(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) console.error('Database opening error:', err.message);
    else console.log('Connected to SQLite database file.');
});

// 2. Create the Appointments Table automatically if it doesn't exist
db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_name TEXT NOT NULL,
            status TEXT DEFAULT 'waiting', -- Options: 'waiting', 'in-consultation', 'completed'
            booked_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);
});

// CONSTANT: Average consultation time per patient (in minutes)
const AVG_CONSULTATION_TIME = 15;
// 3. API: Book an Appointment & Predict Turn Time
// API: Book an Appointment (CORRECTED)
app.post('/api/appointments', (req, res) => {
    const { patientName } = req.body;
    if (!patientName) return res.status(400).json({ error: 'Patient name is required' });

    db.run(`INSERT INTO appointments (patient_name) VALUES (?)`, [patientName], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        
        const currentId = this.lastID;

        // Calculate how many patients are ahead of this one
        db.get(`SELECT COUNT(*) AS count FROM appointments WHERE status = 'waiting' AND id < ?`, [currentId], (err, row) => {
            if (err) return res.status(500).json({ error: err.message });
            
            const patientsAhead = row.count;
            const predictedWaitMinutes = patientsAhead * AVG_CONSULTATION_TIME;

            res.json({
                message: 'Appointment booked successfully',
                appointmentId: currentId,
                patientsAhead,
                predictedWaitMinutes
            });
        });
    });
});
// 4. API: Get Live Queue / Dashboard Data
app.get('/api/appointments/queue', (req, res) => {
    db.all(`SELECT * FROM appointments WHERE status != 'completed' ORDER BY id ASC`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });

        // Calculate dynamic wait times for everyone currently sitting in the waiting room
        const activeQueue = rows.map((patient, index) => {
            return {
                ...patient,
                patientsAhead: index,
                predictedWaitMinutes: index * AVG_CONSULTATION_TIME
            };
        });

        res.json(activeQueue);
    });
});

// 5. API: Update Status (When doctor calls the next patient or finishes a session)
app.post('/api/appointments/:id/status', (req, res) => {
    const { id } = req.params;
    const { status } = req.body; // 'in-consultation' or 'completed'

    db.run(`UPDATE appointments SET status = ? WHERE id = ?`, [status, id], function (err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: `Status updated to ${status}` });
    });
});

app.listen(PORT, () => console.log(`Backend running smoothly on http://localhost:${PORT}`));