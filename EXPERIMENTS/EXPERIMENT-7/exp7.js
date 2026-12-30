// Experiment 7 : Create database "studentDB" with collection "students"
// Run:  mongosh --file exp7.js

const db = connect('mongodb://127.0.0.1:27017/studentDB');

db.createCollection('students');

print('Current database : ' + db.getName());
print('Collections in studentDB :');
printjson(db.getCollectionNames());
