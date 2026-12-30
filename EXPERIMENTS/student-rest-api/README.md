Student REST API

A simple REST API built with Node.js, Express.js and MongoDB (Mongoose) to manage student records. It supports the four basic CRUD operations on the students collection of the studentDB database.

Tech Stack

•  Node.js

•  Express.js

•  MongoDB

•  Mongoose

Prerequisites

•  Node.js installed

•  MongoDB running locally on port 27017 (or a MongoDB Atlas connection string)

Installation

1. Clone the repository

git clone https://github.com/SAKSHAM237/student-rest-api.git

cd student-rest-api

2. Install the dependencies

npm install

3. Start the server (it runs at http://localhost:3000)

node server.js

To use MongoDB Atlas, set the MONGO_URI environment variable before starting the server. By default the API connects to mongodb://127.0.0.1:27017/studentDB.

API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | /students | Add a new student |
| GET | /students | Retrieve all students |
| PUT | /students/:id | Update a student by ID |
| DELETE | /students/:id | Delete a student by ID |

Sample request body (POST / PUT)

{

  "name": "Rahul Kumar",

  "age": 21,

  "branch": "CSE",

  "semester": 3

}

Project Structure

student-rest-api/

├── server.js

├── package.json

├── README.md

└── .gitignore

Testing

The API can be tested using Postman or any other REST client.

Author

Saksham Sharma | Roll No: 2500321540159 | B.Tech CSE-DS (Sec C) | ABES Engineering College | GitHub: [@SAKSHAM237](https://github.com/SAKSHAM237)

## Git commands

```bash
git init
git add .
git commit -m "Initial commit: Student REST API using Express and MongoDB"
git branch -M main
git remote add origin https://github.com/SAKSHAM237/student-rest-api.git
git push -u origin main
```
