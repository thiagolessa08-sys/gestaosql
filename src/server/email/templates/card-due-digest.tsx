import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components"

export interface CardResumoEmail {
  cardId: string
  titulo: string
  projetoNome: string
  /** Já formatado como dd/mm/aaaa */
  prazo: string
  url: string
}

interface CardDueDigestEmailProps {
  recipientName: string
  atrasados: CardResumoEmail[]
  vencemAmanha: CardResumoEmail[]
}

function ListaDeCards({ cards, cor }: { cards: CardResumoEmail[]; cor: string }) {
  return (
    <>
      {cards.map((card) => (
        <Section
          key={card.cardId}
          style={{
            borderLeft: `4px solid ${cor}`,
            padding: "8px 0 8px 12px",
            marginBottom: "12px",
          }}
        >
          <Link
            href={card.url}
            style={{ color: "#1a1a2e", fontSize: "16px", fontWeight: "bold", textDecoration: "none" }}
          >
            {card.titulo}
          </Link>
          <Text style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>
            {card.projetoNome} — prazo {card.prazo}
          </Text>
        </Section>
      ))}
    </>
  )
}

export function CardDueDigestEmail({
  recipientName,
  atrasados,
  vencemAmanha,
}: CardDueDigestEmailProps) {
  const total = atrasados.length + vencemAmanha.length

  return (
    <Html>
      <Head />
      <Preview>
        {total === 1 ? "Você tem 1 card com prazo a acompanhar" : `Você tem ${total} cards com prazo a acompanhar`}
      </Preview>
      <Body style={{ backgroundColor: "#f6f9fc", fontFamily: "sans-serif" }}>
        <Container style={{ maxWidth: "600px", margin: "0 auto", padding: "40px 20px" }}>
          <Heading style={{ color: "#1a1a2e", fontSize: "24px" }}>Seus prazos</Heading>
          <Text style={{ color: "#444", fontSize: "16px" }}>
            Olá {recipientName}, estes são os cards atribuídos a você que precisam de atenção.
          </Text>

          {atrasados.length > 0 && (
            <>
              <Heading as="h2" style={{ color: "#b91c1c", fontSize: "18px", marginTop: "32px" }}>
                Atrasados
              </Heading>
              <ListaDeCards cards={atrasados} cor="#b91c1c" />
            </>
          )}

          {vencemAmanha.length > 0 && (
            <>
              <Heading as="h2" style={{ color: "#b45309", fontSize: "18px", marginTop: "32px" }}>
                Vencem amanhã
              </Heading>
              <ListaDeCards cards={vencemAmanha} cor="#b45309" />
            </>
          )}

          <Hr style={{ borderColor: "#e0e0e0", marginTop: "32px" }} />
          <Text style={{ color: "#aaa", fontSize: "12px" }}>
            SQLTech Gestão — Sistema de Gerenciamento de Sprints
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export default CardDueDigestEmail
