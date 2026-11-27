import Link from "next/link";

export default function NotFound() {
  return (
    <section className="py-28">
      <div className="wrap text-center">
        <p className="kick m-0">404 · Not here</p>
        <h1 className="h2 mt-7">This page is not on the desk.</h1>
        <Link href="/" className="btn btn-white mt-10">
          Back home
        </Link>
      </div>
    </section>
  );
}
