import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";

export const loadPdf = async (filePath) => {
  const loader = new PDFLoader(filePath);
  const docs = await loader.load();

  return docs;
};
