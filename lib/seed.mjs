// Demo data from the challenge pack. Used by the setup script and the Reset button.
export const DOCTORS = [
  ["nadia", "Dr. Nadia Rehman", "General Physician", [1, 2, 3, 4, 5], "10:00", "13:00"],
  ["kashif", "Dr. Kashif Mir", "Dentist", [1, 3, 5], "15:00", "18:00"],
  ["amna", "Dr. Amna Farooq", "Paediatrician (children)", [2, 4], "11:00", "14:00"],
];
export const USERS = [
  ["reception", "Reception", "admin", null],
  ["bilal", "Bilal Hassan", "patient", null],
  ["usama", "Usama Tariq", "patient", null],
  ["rabia", "Rabia Anwar", "patient", null],
  ["hira", "Hira Siddiqui", "patient", null],
  ["dr-nadia", "Dr. Nadia Rehman", "doctor", "nadia"],
  ["dr-kashif", "Dr. Kashif Mir", "doctor", "kashif"],
  ["dr-amna", "Dr. Amna Farooq", "doctor", "amna"],
];
export const emailFor = (id) => `${id.replace("dr-", "")}@shifacare.example`;

const APPOINTMENTS = [
  ["nadia", "bilal", "2026-12-17 11:00", null],
  ["kashif", "usama", "2026-12-16 16:00", null],
  ["amna", "rabia", "2026-12-17 11:00", "For her child"],
];

/** Deletes all appointments, chats, proposals and history, then restores the seed. Run inside a transaction. */
export async function resetDemoData(client) {
  await client.query("truncate change_log, proposals, messages, appointments restart identity");
  for (const row of APPOINTMENTS)
    await client.query("insert into appointments (doctor_id, patient_id, start_at, reason) values ($1,$2,$3,$4)", row);
}
