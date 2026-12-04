# Busca automática de concorrentes

A conta do Mercado Livre continua sendo usada para pedidos e dados próprios. A fonte alternativa Scavio recebe apenas o texto público da busca e a chave da própria Scavio. Tokens do Mercado Livre, dados de compradores e informações financeiras não são enviados a ela.

## Ativação

1. Criar uma conta em https://dashboard.scavio.dev/ no plano gratuito, sem cadastrar cartão ou comprar créditos.
2. Gerar/copiar a API key no painel do serviço.
3. Na Cloudflare: Workers & Pages → painel-mercado-livre → Settings → Runtime variables and secrets → Add variable.
4. Tipo Secret, nome `SCAVIO_API_KEY`, valor igual à API key. Salvar e publicar. Não é necessário alterar `wrangler.jsonc` para incluir o valor.
5. Abrir um anúncio já salvo no dashboard e selecionar Ver concorrentes. Validar cinco anúncios reais antes de considerar a ativação concluída.

## Consumo e comportamento

- A documentação do fornecedor informa 2 créditos por página e 50 créditos iniciais gratuitos. Confirmar condições no cadastro; não há compra ou assinatura feita pelo dashboard.
- Busca apenas quando a comparação de um produto é aberta; nenhuma varredura dos 1.600 anúncios.
- Cache persistente de 24 horas por texto de busca, limite de 5 chamadas novas/dia (Brasília) e 25 chamadas no teste inicial, inclusive tentativas que falham. O painel não aumenta esses limites sozinho.
- Resultados preservam posição e identificação de patrocínio. Excluímos anúncios conhecidos da própria conta e mantemos os cinco primeiros restantes.
- Não aplicamos filtros comerciais adicionais nem trocamos a relevância por menor preço. Resultados da vitrine podem variar por localização ou personalização.
- Preço de pesquisa pode incluir Pix/promoção; não calculamos diferença contra preço normal de venda da API.
- Configuração sem chave, falta de crédito e falha de acesso são sinalizadas, nunca convertidas em resultados fictícios.

Documentação: https://scavio.dev/pt/docs/mercadolibre-search
