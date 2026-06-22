import express from 'express';
const app = express();
app.get('/', (req, res) => res.send('OK'));
const server = app.listen(3000, () => console.log('Server on 3000'));
setInterval(() => {}, 1000);