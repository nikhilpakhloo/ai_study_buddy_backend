import Conversation from "../models/Conversation.model.js";
import Message from "../models/Messages.model.js";
import { User } from "../models/User.model.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { PineconeStore } from "@langchain/pinecone";
import { embeddings } from "../config/embeddings.js";
import { pineconeIndex } from "../services/pinecone.service.js";
import { config } from "../config/rag.js";

const genAI = new GoogleGenerativeAI(config.googleApiKey);

export const getAuthenticatedUser = async (firebaseUid) => {
  const user = await User.findOne({ firebaseUid });

  if (!user) {
    const error = new Error("Authenticated user not found");
    error.statusCode = 401;
    throw error;
  }

  return user;
};

const buildGeminiContents = (messages) => {
  return messages.reduce((contents, msg) => {
    const role = msg.role === "assistant" ? "model" : "user";
    const lastContent = contents[contents.length - 1];

    if (lastContent?.role === role) {
      lastContent.parts.push({ text: msg.content });
      return contents;
    }

    contents.push({
      role,
      parts: [{ text: msg.content }],
    });

    return contents;
  }, []);
};

const askGemini = async (contents) => {
  const model = genAI.getGenerativeModel({ model: config.googleModel });
  const result = await model.generateContent({ contents });
  return result.response.text();
};

const askGeminiStream = async (contents) => {
  const model = genAI.getGenerativeModel({ model: config.googleModel });
  return await model.generateContentStream({ contents });
};

export const createConversation = async (req, res) => {
  try {
    const { title } = req.body;
    const user = await getAuthenticatedUser(req.auth.uid);

    const conversation = await Conversation.create({
      title: title || "New Chat",
      userId: user._id,
    });

    res.status(201).json({
      success: true,
      conversation,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to create conversation",
    });
  }
};

export const sendMessage = async (req, res) => {
  try {
    const { conversationId, message } = req.body;

    if (!conversationId || !message) {
      return res.status(400).json({
        success: false,
        message: "conversationId and message are required",
      });
    }
    const user = await getAuthenticatedUser(req.auth.uid);


    const conversation = await Conversation.findOne({
      _id: conversationId,
      userId: user._id,
    });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
    }

    const userMessage = await Message.create({
      conversationId,
      role: "user",
      content: message,
    });

    const history = await Message.find({ conversationId })
      .sort({ createdAt: 1 })
      .limit(20);

    const contents = buildGeminiContents(history);

    const aiReply = await askGemini(contents);

    const assistantMessage = await Message.create({
      conversationId,
      role: "assistant",
      content: aiReply,
    });

    conversation.updatedAt = new Date();
    await conversation.save();

    res.json({
      success: true,
      userMessage,
      reply: assistantMessage,
    });
  } catch (error) {
    console.error("Send Message Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to send message",
    });
  }
};

export const getConversations = async (req, res) => {
  try {
    const user = await getAuthenticatedUser(req.auth.uid);
    const conversations = await Conversation.find({
      userId: user._id,
    })
      .select("-__v")
      .sort({ updatedAt: -1 });

    res.json({
      success: true,
      count: conversations.length,
      conversations,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to get conversations",
    });
  }
};

export const getMessagesByConversation = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const user = await getAuthenticatedUser(req.auth.uid);

    const conversation = await Conversation.findOne({
      _id: conversationId,
      userId: user._id,
    });
    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
    }

    const messages = await Message.find({ conversationId })
      .select("-__v")
      .sort({ createdAt: 1 });

    res.json({
      success: true,
      count: messages.length,
      messages,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to get messages",
    });
  }
};
export const streamMessage = async (req, res) => {
  try {
    const { conversationId, message } = req.body;

    if (!conversationId || !message) {
      return res.status(400).json({
        success: false,
        message: "conversationId and message are required",
      });
    }

    const conversation = await Conversation.findOne({
      _id: conversationId,
      userId: req.auth.uid,
    });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
    }

    await Message.create({
      conversationId,
      role: "user",
      content: message,
    });

    const history = await Message.find({ conversationId })
      .sort({ createdAt: 1 })
      .limit(20);

    const contents = buildGeminiContents(history);

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const stream = await askGeminiStream(contents);

    let fullReply = "";

    for await (const chunk of stream) {
      const chunkText = chunk.text;

      if (chunkText) {
        fullReply += chunkText;
        res.write(chunkText);
      }
    }

    await Message.create({
      conversationId,
      role: "assistant",
      content: fullReply,
    });

    conversation.updatedAt = new Date();
    await conversation.save();

    res.end();
  } catch (error) {
    console.error("Stream Message Error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Failed to stream message",
        error: error.message,
        status: error.status,
      });
    }

    res.write("\n[STREAM_ERROR]");
    res.end();
  }
};

export const askRagQuestion = async (req, res) => {
  try {
    const { question } = req.body;
    const userId = req.auth.uid;

    if (!question) {
      return res.status(400).json({
        success: false,
        message: "Question is required",
      });
    }

    // 1. Create PineconeStore for user's namespace
    const vectorStore = await PineconeStore.fromExistingIndex(embeddings, {
      pineconeIndex,
      namespace: userId,
    });

    // 2. Similarity search for relevant chunks
    const searchResults = await vectorStore.similaritySearchWithScore(question, 4);

    if (!searchResults || searchResults.length === 0) {
      return res.status(200).json({
        success: true,
        answer: "No relevant documents found. Please upload a PDF first.",
        sources: [],
      });
    }

    // 3. Extract context from search results
    const context = searchResults
      .map(([doc]) => doc.pageContent)
      .join("\n\n");

    // 4. Ask Gemini LLM using retrieved PDF context
    const model = genAI.getGenerativeModel({ model: config.googleModel });

    const systemPrompt = `You are a helpful PDF question-answering assistant.

Rules:
- Answer only using the provided context.
- If the answer is not present in the context, say:
  "I could not find this information in the uploaded PDF."
- Do not make up answers.`;

    const prompt = `Context:
${context}

Question:
${question}`;

    const result = await model.generateContent({
      contents: [
        {
          role: "user",
          parts: [
            { text: systemPrompt + "\n\n" + prompt }
          ]
        }
      ]
    });

    const answer = result.response.text();

    return res.status(200).json({
      success: true,
      answer,
      sources: searchResults.map(([doc, score]) => ({
        score,
        fileName: doc.metadata?.fileName || "unknown",
        page: doc.metadata?.loc?.pageNumber || null,
        text: doc.pageContent,
      })),
    });
  } catch (error) {
    console.error("Ask RAG question error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to answer question",
      error: error.message,
    });
  }
};
