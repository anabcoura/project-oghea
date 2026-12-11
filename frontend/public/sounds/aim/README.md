# Sons do AIM (Oghea)

Coloque aqui os arquivos **originais do AIM** com estes nomes, em qualquer uma
das extensões `.wav`, `.mp3` ou `.ogg`:

| Arquivo | Evento |
| --- | --- |
| `message` | nova mensagem recebida |
| `send` | mensagem enviada |
| `sign_on` | contato entrou (porta abrindo) |
| `sign_off` | contato saiu (porta fechando) |
| `warning` | aviso de Warn |

Exemplo: `message.wav`, `sign_on.mp3`, etc.

Os arquivos são reproduzidos via Web Audio, então o volume/mudo global da
bandeja vale para eles. Enquanto um arquivo não existir, o app usa uma síntese
de emergência para não deixar o evento silencioso (só em desenvolvimento o
console avisa que o pack está faltando).

Os áudios originais do AIM pertencem à AOL/Verizon. Eles não são baixados nem
incluídos automaticamente pelo projeto; devem ser fornecidos por quem for
rodar o app.
