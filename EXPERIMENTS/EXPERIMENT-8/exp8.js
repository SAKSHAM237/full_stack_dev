// Experiment 8 : CRUD operations on studentDB.students
// Run:  mongosh --file exp8.js

const db = connect('mongodb://127.0.0.1:27017/studentDB');

// start fresh so the script can be run again and again
db.students.deleteMany({});

// 1. Insert 5 student records
print('--- 1. Insert 5 student records ---');
const result = db.students.insertMany([
  { name: 'Saksham Sharma', age: 19, branch: 'CSE-DS', semester: 3 },
  { name: 'Riya Sharma',         age: 21, branch: 'CSE-DS', semester: 3 },
  { name: 'Aman Verma',          age: 22, branch: 'IT',     semester: 5 },
  { name: 'Neha Singh',          age: 20, branch: 'CSE',    semester: 3 },
  { name: 'Karan Gupta',         age: 23, branch: 'ECE',    semester: 7 }
]);
print('Inserted records : ' + Object.keys(result.insertedIds).length);

// 2. Find all students older than 20
print('--- 2. Students older than 20 ---');
printjson(db.students.find({ age: { $gt: 20 } }).toArray());

// 3. Update a student's age using $set
print('--- 3. Update age of Riya Sharma to 25 using $set ---');
printjson(db.students.updateOne({ name: 'Riya Sharma' }, { $set: { age: 25 } }));
printjson(db.students.find({ name: 'Riya Sharma' }).toArray());

// 4. Delete one student
print('--- 4. Delete one student (Aman Verma) ---');
printjson(db.students.deleteOne({ name: 'Aman Verma' }));

// Final collection
print('--- Final students collection ---');
printjson(db.students.find().toArray());
