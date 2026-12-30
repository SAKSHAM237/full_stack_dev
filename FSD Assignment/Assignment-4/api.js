const express = require("express");
const router = express.Router();

let students = [
  { id: 1, name: "Aarav" },
  { id: 2, name: "Diya" },
];

router.get("/", (req, res) => {
  res.json(students);
});

router.get("/:id", (req, res) => {
  const student = students.find((s) => s.id == req.params.id);
  res.json(student);
});

router.post("/", (req, res) => {
  const student = { id: students.length + 1, name: req.body.name };
  students.push(student);
  res.json(student);
});

router.put("/:id", (req, res) => {
  const student = students.find((s) => s.id == req.params.id);
  student.name = req.body.name;
  res.json(student);
});

router.delete("/:id", (req, res) => {
  students = students.filter((s) => s.id != req.params.id);
  res.json({ message: "Deleted" });
});

module.exports = router;