Nexus AI — pacote completo de implementação
Interface web responsiva/PWA e base Android via Capacitor. Backend Node.js mantém segredos fora do navegador.
Funcionalidades incluídas
Chat com seleção entre OpenRouter, Groq e Gemini.
Mensagens multimodais com imagem (a compatibilidade depende do modelo selecionado).
Histórico local de conversas.
Memória editável local.
Biblioteca de documentos PDF, DOCX, TXT, MD e CSV; o texto extraído é anexado como contexto às conversas.
Leitura de páginas públicas com validação de endereço e extração de texto.
Pesquisa web via Tavily.
Gravação de voz e transcrição via Groq Whisper.
Geração de imagem através de endpoint compatível com API OpenAI.
PWA instalável e configuração Capacitor para Android.
Implantação direta no Replit
Cria um Repl Node.js e carrega/extrai o conteúdo deste ZIP na raiz.
No painel Secrets, adiciona pelo menos uma chave: OPENROUTER_API_KEY, GROQ_API_KEY ou GEMINI_API_KEY.
Para ativar pesquisa, adiciona TAVILY_API_KEY.
Para geração de imagens, adiciona IMAGE_API_KEY, e se necessário IMAGE_API_URL e IMAGE_MODEL.
Executa npm install e npm start (ou o botão Run, configurado para npm start).
Importante: as chaves são credenciais privadas. Nunca as coloques no frontend, no GitHub público ou neste ZIP. Fornecedores podem cobrar ou impor limites; “gratuito” não significa ilimitado.
Aplicação Android
Publica primeiro o backend/site no Replit com HTTPS.
Edita capacitor.config.json e substitui https://COLOCA-O-URL-DO-TEU-REPL-AQUI pelo URL HTTPS público real do teu Repl.
Num ambiente com Node.js, Android Studio e Android SDK: npm install, npx cap add android, npx cap sync android, npx cap open android.
No Android Studio, gera APK/AAB em Build > Generate Signed Bundle / APK. A assinatura e publicação exigem configuração da tua conta.
O que significa “aprender”
A Nexus pode consultar a memória e os documentos adicionados como contexto. Isto é recuperação de conhecimento (RAG simples), não retreino dos pesos do modelo. Memória e documentos desta versão ficam no armazenamento local do navegador e não sincronizam automaticamente entre dispositivos.
Limites e requisitos reais
Não é possível ter vários modelos avançados, pesquisa, transcrição e geração de imagem sem fornecedores externos, respetivas chaves e limites de uso.
Para análise de imagens, escolhe um modelo multimodal que aceite imagens (por exemplo, um modelo de visão no OpenRouter ou Gemini).
O leitor de páginas não consegue aceder a conteúdos privados, páginas que exigem login, nem sites que bloqueiem automação.
A aplicação Android é uma base Capacitor que carrega o site publicado; gerar o APK requer Android Studio/SDK.
Esta versão ainda não inclui contas, base de dados cloud multiutilizador, sincronização, pagamentos ou treino próprio. Não são ativados por simples carregamento do ZIP.
Segurança antes de disponibilizar ao público
Adicionar autenticação e quotas por utilizador, política de privacidade, gestão de abuso, logs sem segredos e revisão periódica das dependências. O leitor de links tem validação de IP e redirecionamentos, mas deve ser sujeito a auditoria antes de uso público.
