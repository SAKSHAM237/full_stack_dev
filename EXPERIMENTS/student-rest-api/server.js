const express = require('express');
const mongoose = require('mongoose');
const app = express();
app.use(express.json());
const Student = mongoose.model('Student', new mongoose.Schema({
  name: String, age: Number, branch: String, semester: Number
}));
app.post('/students', async (req, res) => {
  try { res.status(201).json(await Student.create(req.body)); }
  catch (err) { res.status(400).json({ error: err.message }); }
});
app.get('/students', async (req, res) => {
  try { res.json(await Student.find()); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
app.put('/students/:id', async (req, res) => {
  try {
    const student = await Student.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!student) return res.status(404).json({ error: 'Student not found' });
    res.json(student);
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.delete('/students/:id', async (req, res) => {
  try {
    const student = await Student.findByIdAndDelete(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found' });
    res.json({ message: 'Student deleted successfully' });
  } catch (err) { res.status(400).json({ error: err.message }); }
});
mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/studentDB')
  .then(() => app.listen(3000, () => console.log('Server running at http://localhost:3000')))
  .catch(err => { console.error(err.message); process.exit(1); });
