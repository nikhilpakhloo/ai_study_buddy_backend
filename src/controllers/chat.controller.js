import Conversation from "../models/Conversation.model.js";
import Message from "../models/Messages.model.js";
import { User } from "../models/User.model.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { PineconeStore } from "@langchain/pinecone";
import { embeddings } from "../config/embeddings.js";
import { pineconeIndex } from "../services/pinecone.service.js";
import { config } from "../config/rag.js";

const genAI = new GoogleGenerativeAI(config.googleApiKey);

const systemInstruction = `You are a document-grounded RAG assistant for uploaded PDFs.

Rules:
- For greetings and small courtesy messages such as "hi", "hello", "hey", "good morning", "good evening", "how are you", "thanks", and similar messages, reply briefly and politely.
- For every other user question, answer only from the provided retrieved document context.
- Do not answer from general knowledge, memory, assumptions, or training data.
- If the retrieved context does not contain the answer, say exactly:
  "I could not find this information in the uploaded PDF."
- Do not make up answers.
- Keep answers concise and directly related to the uploaded document.`;

const greetingPattern =
  /^(hi|hello|hey|hii|hiya|good\s+(morning|afternoon|evening)|how\s+are\s+you|what'?s\s+up|thanks|thank\s+you|ok|okay)\b[!.?\s]*$/i;

const isGreeting = (message) => greetingPattern.test(message.trim());

const greetingReply =
  "Hello! Upload a PDF and ask me questions about it. I will answer only from the document.";

const getRagSearchResults = async (question, userId) => {
  const vectorStore = await PineconeStore.fromExistingIndex(embeddings, {
    pineconeIndex,
    namespace: userId,
  });

  return vectorStore.similaritySearchWithScore(question, 4);
};

const buildRagPrompt = (context, question) => `Context:
${context}

Question:
${question}`;

const formatSources = (searchResults) =>
  searchResults.map(([doc, score]) => ({
    score,
    fileName: doc.metadata?.fileName || "unknown",
    page: doc.metadata?.loc?.pageNumber || null,
    text: doc.pageContent,
  }));

const answerRagQuestion = async (question, userId) => {
  if (isGreeting(question)) {
    return {
      answer: greetingReply,
      sources: [],
    };
  }

  const searchResults = await getRagSearchResults(question, userId);

  if (!searchResults || searchResults.length === 0) {
    return {
      answer: "No relevant documents found. Please upload a PDF first.",
      sources: [],
    };
  }

  const context = searchResults.map(([doc]) => doc.pageContent).join("\n\n");
  const model = genAI.getGenerativeModel({ model: config.googleModel });
  const result = await model.generateContent({
    contents: [
      {
        role: "user",
        parts: [{ text: systemInstruction + "\n\n" + buildRagPrompt(context, question) }],
      },
    ],
  });

  return {
    answer: result.response.text(),
    sources: formatSources(searchResults),
  };
};

const streamRagQuestion = async (question, userId, onChunk) => {
  if (isGreeting(question)) {
    onChunk(greetingReply);
    return greetingReply;
  }

  const searchResults = await getRagSearchResults(question, userId);

  if (!searchResults || searchResults.length === 0) {
    const answer = "No relevant documents found. Please upload a PDF first.";
    onChunk(answer);
    return answer;
  }

  const context = searchResults.map(([doc]) => doc.pageContent).join("\n\n");
  const model = genAI.getGenerativeModel({ model: config.googleModel });
  const stream = await model.generateContentStream({
    contents: [
      {
        role: "user",
        parts: [{ text: systemInstruction + "\n\n" + buildRagPrompt(context, question) }],
      },
    ],
  });

  let fullReply = "";

  for await (const chunk of stream.stream) {
    const chunkText = chunk.text();

    if (chunkText) {
      fullReply += chunkText;
      onChunk(chunkText);
    }
  }

  return fullReply;
};

export const getAuthenticatedUser = async (firebaseUid) => {
  const user = await User.findOne({ firebaseUid });

  if (!user) {
    const error = new Error("Authenticated user not found");
    error.statusCode = 401;
    throw error;
  }

  return user;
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

    const { answer: aiReply } = await answerRagQuestion(message, req.auth.uid);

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

    await Message.create({
      conversationId,
      role: "user",
      content: message,
    });

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const fullReply = await streamRagQuestion(message, req.auth.uid, (chunkText) => {
      res.write(chunkText);
    });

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

    const { answer, sources } = await answerRagQuestion(question, userId);

    return res.status(200).json({
      success: true,
      answer,
      sources,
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
