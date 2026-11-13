const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();

app.use(express.json());

// د CORS اجازه ورکول تر څو اپلیکیشن په اسانۍ سره ورسره وصل شي
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
});

app.use(express.static(path.join(__dirname, 'public')));

const CONFIG_FILE = path.join(__dirname, 'config.json');

// ۱. کله چې څوک اصلي لینک پرانیزي، د اډمین پینل (index.html) ښکاره شي
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ۲. د اپلیکیشن او پینل لپاره د معلوماتو لاره
app.get('/api/config', (req, res) => {
    fs.readFile(CONFIG_FILE, 'utf8', (err, data) => {
        if (err) {
            return res.status(500).json({ error: 'Could not read config file' });
        }
        res.setHeader('Content-Type', 'application/json');
        res.send(data);
    });
});

// ۳. د معلوماتو د تازه کولو لاره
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
