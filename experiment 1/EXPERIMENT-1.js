const { EventEmitter } = require('events');

// ---------- Part A: Custom EventEmitter (greet / exit) ----------
const myEmitter = new EventEmitter();

myEmitter.on('greet', (name) => {
    console.log(`Hello, ${name}! Welcome to Node.js`);
});

myEmitter.on('exit', () => {
    console.log('Application Closed.');
});

myEmitter.emit('greet', 'Saksham');
myEmitter.emit('exit');

// ---------- Part B: DOM-like event handling using events ----------
class Button extends EventEmitter {}
const button = new Button();

button.on('click', () => console.log('Button Clicked'));
button.on('mouseover', () => console.log('Mouse is over the button.'));

button.emit('click');
button.emit('mouseover');

// ---------- Part C: Visualizing the event loop ----------
console.log("Program Started");

setTimeout(() => {
    console.log("1. setTimeout executed");
}, 5000);

setImmediate(() => {
    console.log("2. setImmediate executed");
});

process.nextTick(() => {
    console.log("3. process.nextTick executed");
});

console.log("Program Ended");