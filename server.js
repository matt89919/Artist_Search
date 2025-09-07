import express, { response } from "express"
import cors from "cors"
import axios from "axios";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import {MongoClient, ServerApiVersion} from "mongodb"
import crypto from "crypto"
import { fileURLToPath } from 'url';
import path from "path";
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(cors({
    origin: 'http://localhost:4200'
}));

app.use(express.static(path.join(__dirname, 'frontend/dist/frontend/browser')));
app.use(express.json());

const SECRET_KEY = 'ewioj wijior';
let Xapp_token = {
    token: '',
    expire: 0
}

let artist_id = '';

const uri = "mongodb+srv://test:12345678m@cluster0.3ghgsei.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0";
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function connect() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } catch(error) {
    console.error(error);
    await client.close();
  }
}
connect().catch(console.dir);


async function getxapptoken() {
    if(Xapp_token.token && Date.now() < Xapp_token.expire) return;

    const url = "https://api.artsy.net/api/tokens/xapp_token"
    const param = {
        "client_id": "7f074759ec6742eba1c2",
        "client_secret": "1aabfb8baec7624b5d19ab3c9b2b27b3"
    }

    try {
        const response = await axios.post(url, param);
        console.log(response);
        Xapp_token.token = response.data.token;
        Xapp_token.expire = new Date(response.data.expires_at).getTime() - 10000;
        console.log(Xapp_token.token);
        return;
    }catch (error) {
            console.error('Error fetching data:', error);
    }
}

app.put('/api/add_favorite', async (req, res) => {
  const { artist_id, email, img } = req.body;

  const favorite = {
    artist: artist_id,
    ts: new Date(),
    img: img
  }
  console.log(favorite);

  try {
    const result = await client.db("HW3").collection('users').updateOne(
      { email: email },
      { $push: { favorite: favorite } }
    );

    if (result.modifiedCount === 1) {
      res.json({ message: 'Favorite added successfully' });
    } else {
      res.status(404).json({ message: 'Cant add artist' });
    }
  } catch (err) {
    console.error('Error adding favorite:', err);
    res.status(500).json({ message: 'Server error during favorite add' });
  }

});

app.put('/api/del_favorite', async (req, res) => {
  const { artist_id, email } = req.body;

  try {
    const result = await client.db("HW3").collection('users').updateOne(
      { email: email },
      { $pull: { favorite: { artist: artist_id } } }
    );

    if (result.modifiedCount === 1) {
      res.json({ message: 'Removed successfully' });
    } else {
      res.status(404).json({ message: 'Cant delete artist' });
    }
  } catch (err) {
    console.error('Error removing favorite:', err);
    res.status(500).json({ message: 'Server error during favorite removal' });
  }

});

app.get('/api/get_favorite', async (req, res) => {
  const email = req.query.email;

  const user = await client.db("HW3").collection('users').findOne({ email });
  if (!user) {
      return res.status(400).json({ message: 'Email is incorrect.' });
  }

  console.log(user.favorite);
  res.json(user.favorite);
});

app.post('/api/register', async (req, res) => {
    const { name, email, password } = req.body;

    if (await client.db("HW3").collection('users').findOne({ email })) {
      return res.status(400).json({ message: 'Email already exists' });
    }
  
    const hashedPassword = await bcrypt.hash(password, 10);
    const emailHash = crypto.createHash('md5').update(email.trim().toLowerCase()).digest('hex');
    const userimg = `https://www.gravatar.com/avatar/${emailHash}?d=identicon`;
  
    const newUser = { date: Date.now(), name: name, email: email, password: hashedPassword, userimg: userimg, favorite:[]};
    const result = await client.db("HW3").collection('users').insertOne(newUser);
    newUser._id = result.insertedId;

    const token = jwt.sign({ id: newUser._id, email: newUser.email }, SECRET_KEY, { expiresIn: '1h' });
  
    res.json({ token, user: { id: newUser._id, username: newUser.name, email: newUser.email, userimg: newUser.userimg } });
  });

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
  
    const user = await client.db("HW3").collection('users').findOne({ email });
    if (!user) {
        return res.status(400).json({ message: 'Password or email is incorrect.' });
    }
  
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ message: 'Password or email is incorrect.' });

    //console.log(user)

    const token = jwt.sign({ id: user._id, email: user.email }, SECRET_KEY, { expiresIn: '1h' });
    console.log({ token, user: { id: user._id, username: user.name, email: user.email } });
    res.json({ token, user: { id: user._id, username: user.name, email: user.email, userimg: user.userimg } });
  });

app.delete('/api/delete/:email', async (req, res) => {
    const email = req.params.email;
  
    try {
      const result = await client.db("HW3").collection('users').deleteOne({ email: email });
      
      if (result.deletedCount === 1) {
        console.log(`${email} deleted`);
        res.json({ message: 'User deleted successfully' });
      } else {
        res.status(404).json({ message: 'User not found' });
      }
    } catch (err) {
      console.error('Error deleting user:', err);
      res.status(500).json({ message: 'Server error during deletion' });
    }
  });


app.get('/api/search', async(req, res) => {
    await getxapptoken();
    const artist_name =  req.query.name;
    const url = 'https://api.artsy.net/api/search'
    const header = {"X-XAPP-Token" : Xapp_token.token}
    const param = {
        "q" : artist_name,
        "size": 10,
        "type": "artist"
    }
    try {
        const response = await axios.get(url, {headers: header,params: param});
        console.log(response);
        res.json(response.data);
    }catch (error) {
        res.json(error);
    }
});

app.get('/api/get_detail', async(req, res) => {
    await getxapptoken();
    const artist_href =  req.query.href;
    const header = {"X-XAPP-Token" : Xapp_token.token};
    try {
        const response = await axios.get(artist_href, {headers: header});
        artist_id = response.data.id;
        res.json(response.data);
    }catch (error) {
        res.json(error);
    }
    console.log(artist_id);
});

app.get('/api/artwork', async(req, res) => {
    await getxapptoken();
    const header = {"X-XAPP-Token" : Xapp_token.token};
    const url = 'https://api.artsy.net/api/artworks';
    const param = {artist_id: artist_id};
    try {
        const response = await axios.get(url, {headers: header, params: param});
        res.json(response.data);
    }catch (error) {
        res.json(error);
    }
});

app.get('/api/sim_artist', async(req, res) => {
    await getxapptoken();
    const header = {"X-XAPP-Token" : Xapp_token.token};
    const href =  req.query.href;
    try {
        const response = await axios.get(href, {headers: header});
        res.json(response.data);
    }catch (error) {
        res.json(error);
    }
});


app.get('/api/genes', async(req, res) => {
    await getxapptoken();
    const header = {"X-XAPP-Token" : Xapp_token.token};
    const url = 'https://api.artsy.net/api/genes';
    const artwork_id = req.query.artwork_id;
    const param = {
        "artwork_id": artwork_id,
        "size": 10
    };
    try {
        const response = await axios.get(url, {headers: header, params: param});
        res.json(response.data);
    }catch (error) {
        res.json(error);
    }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend/dist/frontend/browser/index.html'));
});



const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});