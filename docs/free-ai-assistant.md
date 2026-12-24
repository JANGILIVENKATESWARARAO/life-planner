# Free AI for the Assistant page

The Assistant uses your own free key. The key, settings and chat stay in this browser (IndexedDB). They are never written to Excel.

| Service | Free limit (Dec 2026) | Get a key |
| --- | --- | --- |
| Groq (recommended) | About 30 a minute, 1,000 a day (`openai/gpt-oss-120b`) | https://console.groq.com/keys |
| Google Gemini | Flash about 20 a day, Flash-Lite about 500 a day | https://aistudio.google.com/apikey |
| OpenRouter | `:free` models, about 50 a day (`openrouter/free`) | https://openrouter.ai/keys |
| Ollama / LM Studio | Free, runs on your computer | Set `OLLAMA_ORIGINS` to allow this site |

"Let the assistant read my planner" is off by default. When on, a short copy of your lists is sent with each question.

## What the Assistant can do

- Answer about your day. With "Read my planner" on, the planner itself works out what is pending today and what is overdue, and gives the model that exact list.
- Create notes in the Notebook, with headings, lists and checklists.
- Add items to any list: tasks, events, expenses, goals and your own lists.
- Change items, for example mark a task done.
- It cannot delete anything.

Every change shows in the chat with Open and Undo. The chat only says a change is done after the planner saved it.
The names of your lists and fields are always sent, so it knows where to put things. Your rows are only sent when "Read my planner" is on.
