import express from 'express';
import dotenv from 'dotenv';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { GoogleGenAI } from '@google/genai';

// Load environment variables
dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static('public'));

// Endpoint: Get default keys from .env
app.get('/api/default-keys', (req, res) => {
  res.json({
    success: true,
    keys: {
      newFreeKey: process.env.NEW_FREE_API_KEY || '',
      oldFreeKey: process.env.OLD_FREE_API_KEY || '',
      paidKey: process.env.PAID_API_KEY || ''
    }
  });
});

// Endpoint: List models dynamically using standard REST API (to ensure neutrality and get all models)
app.post('/api/list-models', async (req, res) => {
  const { apiKey } = req.body;
  
  if (!apiKey) {
    return res.status(400).json({ success: false, error: 'API key is required' });
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        error: data.error?.message || response.statusText,
        status: response.status
      });
    }

    // Extract names and simplify them (e.g. models/gemini-2.5-flash -> gemini-2.5-flash)
    const models = data.models
      ? data.models.map(m => ({
          name: m.name.replace(/^models\//, ''),
          displayName: m.displayName || m.name,
          description: m.description || '',
          supportedMethods: m.supportedGenerationMethods || []
        }))
      : [];

    res.json({ success: true, models });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message || String(error) });
  }
});

// Endpoint: Run generate content test for a specific SDK, Key, and Model
app.post('/api/run-test', async (req, res) => {
  const { sdk, apiKey, model, prompt, useSearch } = req.body;

  if (!sdk || !apiKey || !model || !prompt) {
    return res.status(400).json({
      success: false,
      error: 'Missing required parameters: sdk, apiKey, model, and prompt are all required.'
    });
  }

  const startTime = Date.now();

  try {
    let resultText = '';
    const isEmbedding = model.includes('embedding');
    const searchEnabled = useSearch === true && !isEmbedding;

    if (sdk === 'new') {
      // New SDK (@google/genai)
      const ai = new GoogleGenAI({ apiKey });
      if (isEmbedding) {
        const response = await ai.models.embedContent({
          model: model,
          contents: prompt
        });
        const values = (response.embedding && response.embedding.values)
          || (response.embeddings && response.embeddings[0] && response.embeddings[0].values)
          || (response.embeddings && response.embeddings.values)
          || [];
        resultText = `Embedding Success (Dimensions: ${values.length}, Sample: [${values.slice(0, 5).join(', ')}...])`;
      } else {
        const response = await ai.models.generateContent({
          model: model,
          contents: prompt,
          config: searchEnabled ? { tools: [{ googleSearch: {} }] } : undefined
        });
        resultText = response.text || '';
      }
    } else if (sdk === 'old') {
      // Old SDK (@google/generative-ai)
      const genAI = new GoogleGenerativeAI(apiKey);
      if (isEmbedding) {
        const modelInstance = genAI.getGenerativeModel({ model: model });
        const response = await modelInstance.embedContent(prompt);
        const values = (response.embedding && response.embedding.values) || [];
        resultText = `Embedding Success (Dimensions: ${values.length}, Sample: [${values.slice(0, 5).join(', ')}...])`;
      } else {
        const modelInstance = genAI.getGenerativeModel({
          model: model,
          tools: searchEnabled ? [{ googleSearch: {} }] : undefined
        });
        const response = await modelInstance.generateContent(prompt);
        const result = await response.response;
        resultText = result.text();
      }
    } else {
      throw new Error(`Unsupported SDK selection: ${sdk}`);
    }

    const latencyMs = Date.now() - startTime;
    res.json({
      success: true,
      text: resultText,
      latencyMs
    });
  } catch (error) {
    const latencyMs = Date.now() - startTime;
    console.error(`[Test Failed] SDK: ${sdk}, Model: ${model}. Error:`, error);

    // Try to extract HTTP status code if available
    let statusCode = 500;
    let errorMessage = error.message || String(error);

    // Common SDK structures for status codes
    if (error.status) {
      statusCode = error.status;
    } else if (error.statusCode) {
      statusCode = error.statusCode;
    } else if (error.response && error.response.status) {
      statusCode = error.response.status;
    }

    res.json({
      success: false,
      error: errorMessage,
      status: statusCode,
      latencyMs
    });
  }
});

// Start the server
app.listen(port, () => {
  console.log(`Gemini SDK Test Server is running at http://localhost:${port}`);
});
