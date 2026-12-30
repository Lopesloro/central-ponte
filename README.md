# Central: ponte

Endereço fixo da Central da Agência no Render. O serviço não guarda dados: passa cada pedido ao Mac, que responde pela mesma conexão de saída.

Não há segredo aqui. O Mac assina cada chamada com uma chave privada que nunca sai dele; `config.json` tem só a chave pública; a variável `TOPICO` é o canal do ntfy que acorda o Mac. O serviço dorme quando ninguém usa.

Teste: `npm test`
