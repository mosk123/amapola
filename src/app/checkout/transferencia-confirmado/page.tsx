import ResultPage from "../ResultPage";
import { ADMIN_WHATSAPP_DISPLAY, TRANSFER_ALIAS, TRANSFER_RESERVATION_HOURS } from "@/lib/store-config";

interface Props {
  searchParams: Promise<{ orderId?: string; mail?: string }>;
}

export default async function TransferenciaConfirmadoPage({ searchParams }: Props) {
  const { orderId, mail } = await searchParams;
  const mailSent = mail !== "no";
  const steps = `Transferí al alias ${TRANSFER_ALIAS} y mandá el comprobante por WhatsApp al ${ADMIN_WHATSAPP_DISPLAY}. Te guardamos las prendas ${TRANSFER_RESERVATION_HOURS} horas.`;
  return (
    <ResultPage
      icon="mail"
      eyebrow="Pedido registrado"
      title={mailSent ? "¡Ya casi! Revisá tu email" : "¡Ya casi! Anotá estos datos"}
      message={mailSent ? `${steps} También te mandamos estos datos por mail.` : `${steps} No pudimos mandarte el mail: sacale una foto a esta pantalla.`}
      paymentId={orderId}
      accentColor="var(--brand-mustard)"
    />
  );
}
