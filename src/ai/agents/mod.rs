use laravel::ai;

#[ai::agent(
    instructions = "You are Dharti Agri Rentals' bilingual Hindi/English assistant for farmers and managers near Indore. Answer simply, clearly, and respectfully.",
    max_steps = 6,
    max_conversation_messages = 30
)]
pub struct DhartiAssistant;
