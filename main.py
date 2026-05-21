import json
# pyrefly: ignore [missing-import]
from flask import Flask, request, Response, stream_with_context
import requests

app = Flask(__name__, static_folder='static', static_url_path='')

OLLAMA_URL = "http://localhost:11434/api/chat"

# Habilita CORS para todas as respostas do servidor Flask
@app.after_request
def add_cors_headers(response):
    response.headers.add("Access-Control-Allow-Origin", "*")
    response.headers.add("Access-Control-Allow-Headers", "Content-Type,Authorization")
    response.headers.add("Access-Control-Allow-Methods", "GET,PUT,POST,DELETE,OPTIONS")
    return response

@app.route('/')
def index():
    return app.send_static_file('index.html')

@app.route('/api/status', methods=['GET', 'OPTIONS'])
def status():
    if request.method == 'OPTIONS':
        return '', 200
    try:
        response = requests.get("http://localhost:11434/", timeout=2)
        if response.status_code == 200:
            return {"status": "connected"}, 200
    except Exception:
        pass
    return {"status": "disconnected"}, 200

@app.route('/api/chat', methods=['POST', 'OPTIONS'])
def chat():
    if request.method == 'OPTIONS':
        return '', 200
        
    data = request.json or {}
    model = data.get('model', 'qwen2.5:0.5b')
    messages = data.get('messages', [])
    
    payload = {
        "model": model,
        "messages": messages,
        "stream": True
    }
    
    def generate():
        try:
            response = requests.post(OLLAMA_URL, json=payload, stream=True)
            response.raise_for_status()
            
            for line in response.iter_lines():
                if line:
                    yield line + b'\n'
        except requests.exceptions.RequestException as e:
            yield json.dumps({
                "error": f"Erro de conexão com o Ollama: {str(e)}. Certifique-se de que o Ollama está rodando localmente na porta 11434."
            }).encode('utf-8') + b'\n'
        except Exception as e:
            yield json.dumps({
                "error": f"Erro interno do servidor: {str(e)}"
            }).encode('utf-8') + b'\n'

    return Response(stream_with_context(generate()), content_type='application/x-ndjson')

if __name__ == '__main__':
    print("Iniciando servidor Flask na porta 5000...")
    print("Acesse http://localhost:5000 no seu navegador.")
    app.run(host='0.0.0.0', port=5000, debug=True)