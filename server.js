const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();

app.use(express.json());

// دلته د پبلک فولډر پته په بشپړ مطلق (Absolute) شکل ورکوو ترڅو سرور یې پرانیستلای شي
app.use(express.static(path.join(__dirname, 'public')));

const CONFIG_FILE = path.join(__dirname, 'config.json');

// ۱. کله چې څوک د سرور اصلی لینک په براوزر کې پرانیزي، د index.html پاڼه ورته راوایه
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ۲. اپلیکیشن او اډمین پینل ته د معلوماتو ورکولو لاره
app.get('/api/config', (req, res) => {
    fs.readFile(CONFIG_FILE, 'utf8', (err, data) => {
        if (err) {
            return res.status(500).json({ error: 'Could not read config file' });
        }
        res.setHeader('Content-Type', 'application/json');
        res.send(data);
    });
});

// ۳. د معلوماتو د تازه کولو (Update / Save) لاره
app.post('/api/update', (req, res) => {
    const { bot_token, chat_id, urlweb, active } = req.body;
    
    fs.readFile(CONFIG_FILE, 'utf8', (err, data) => {
        if (err) return res.status(500).json({ error: 'Error reading config' });
        
        let config = JSON.parse(data);
        if (bot_token !== undefined) config.bot_token = bot_token;
        if (chat_id !== undefined) config.chat_id = chat_id;
        if (urlweb !== undefined) config.urlweb = urlweb;
        if (active !== undefined) config.active = active;

        fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2), (err) => {
            if (err) return res.status(500).json({ error: 'Error saving config' });
            res.json({ success: true, message: 'Settings updated successfully!', config });
        });
    });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
