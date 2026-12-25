import ResultPage from "./checkout/ResultPage";

export default function NotFound() {
  return (
    <ResultPage
      icon="search"
      eyebrow="No la encontramos"
      title="Esta página no está"
      message="Puede que la prenda ya no esté en la tienda o que el link esté mal escrito."
    />
  );
}
