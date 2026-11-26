# AUTORIZA_CESF (3DS)

Painel do professor para autorização de saída de sala. HTML + CSS + JavaScript (ES modules) + Firebase (Auth e Firestore).

## Estrutura
- index.html – página do professor
- css/style.css – estilos
- js/app.js – lógica (regras, Firestore, login)
- js/firebase-config.js – COLE AQUI o firebaseConfig do seu projeto
- firestore.rules – regras de segurança do banco
- firebase.json – configuração do Hosting e das regras

## Rodar localmente
Precisa de servidor HTTP (módulos ES não funcionam abrindo o arquivo direto):
    npx serve .

## Publicar
    npm i -g firebase-tools
    firebase login
    firebase init        (use o projeto existente; mantenha firebase.json e firestore.rules)
    firebase deploy

## Coleções do Firestore
- turmas: { nome }
- alunos: { nome, turma_id }
- autorizacoes: { aluno_id, professor, professor_uid, destino, horario_saida, horario_retorno, status }
  status: ATIVA | CONCLUIDA | EXPIRADA
