const express = require("express");
const api = require("./api");

const app = express();

app.use(express.json());
app.use("/students", api);

app.listen(3000, () => {
  console.log("Server running on port 3000");
});