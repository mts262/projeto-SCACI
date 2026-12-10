import express from "express";
import prisma from "./database.js";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import clienteRoutes from "./cliente/clienteRoutes.js";
import corretorRoutes from "./corretor/corretorRoutes.js";
import funcionarioRoutes from "./funcionario/funcionarioRoutes.js"
import compradorRoutes from "./comprador/compradorRoutes.js";
import imovelRoutes from "./imovel/imovelRoutes.js";

const app = express();

app.use(cors());
app.use(express.json());

// Caminho da pasta frontend (está ao lado da pasta backend)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendPath = path.join(__dirname, "..", "..", "frontend");

// http://localhost:3000  ->  abre a tela inicial
app.get("/", (req, res) => {
  res.redirect("/tela-inicial/index.html");
});

// Serve o frontend inteiro (incluindo a pasta shared)
app.use(express.static(frontendPath));

// Serve os arquivos enviados (comprovantes e certidões) para o navegador
app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));

app.use(clienteRoutes);
app.use(corretorRoutes);
app.use(funcionarioRoutes);
app.use(compradorRoutes);
app.use(imovelRoutes);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  app.listen(3000, async () => {
    console.log("Servidor rodando na porta 3000");

    try {
        await prisma.$queryRaw`SELECT 1`;
        console.log("Banco de dados conectado!");
    } catch (error) {
        console.error("Erro ao acessar o banco:", error);
    }
  });
}

export default app;
