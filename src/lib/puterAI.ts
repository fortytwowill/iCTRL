export interface PuterAIMessage {
 role: "user" | "assistant";
 content: string;
}

export async function askPuterAI(prompt: string, context?: string): Promise<string> {
 if (!(window as any).puter) {
 throw new Error("Puter JS not loaded");
 }

 const systemPrompt = `You are an inventory management assistant for iCTRL. 
 Context: ${context || "No specific context provided."}
 Keep answers concise and helpful.`;

 try {
 const response = await (window as any).puter.ai.chat([
 { role: "system", content: systemPrompt },
 { role: "user", content: prompt }
 ]);
 return response?.message?.content || "No response from AI.";
 } catch (error) {
 console.error("Puter AI error:", error);
 throw new Error("AI service unavailable.");
 }
}