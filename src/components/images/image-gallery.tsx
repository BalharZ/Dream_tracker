import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Image as ImageIcon, Loader2, Search, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { type ImageResults, SearchLimitError, searchImages } from "@/lib/image-search";

const SOURCE_LINKS = { Pexels: "https://www.pexels.com", Openverse: "https://openverse.org" };

export function ImageGallery({
  onSelect,
  isOpen,
  setIsOpen,
}: {
  onSelect: (imageUrl: string) => void;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ImageResults | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setResults(null);
    setMessage("");
  }, [isOpen]);

  // Only on Enter or the button, never while typing: free searches are limited.
  const search = async () => {
    if (!query.trim() || loading) return;
    setLoading(true);
    setMessage("");
    try {
      const found = await searchImages(query);
      setResults(found);
      if (!found.images.length) setMessage("No photos found. Try a simpler word in English.");
    } catch (error) {
      setResults(null);
      setMessage(
        error instanceof SearchLimitError
          ? "You've used up today's photo searches. Upload your own photo or try again tomorrow."
          : "Search isn't working right now. Check your connection or upload your own photo.",
      );
    } finally {
      setLoading(false);
    }
  };

  const uploadImage = async (file: File) => {
    if (!user) return;
    setLoading(true);
    try {
      // Storage refuses accents and some symbols in names, so only the extension is kept.
      const extension = file.name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || "jpg";
      const fileName = `${user.id}/${Date.now()}.${extension}`;
      const { error } = await supabase.storage.from("images").upload(fileName, file);
      if (error) throw error;
      const { data } = supabase.storage.from("images").getPublicUrl(fileName);
      onSelect(data.publicUrl);
      setIsOpen(false);
    } catch (error) {
      toast({
        title: "Couldn't upload the photo",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Choose a photo</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              type="search"
              enterKeyHint="search"
              placeholder="Beach, new car, guitar…"
              aria-label="Search photos"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                search();
              }}
              className="flex-1"
            />
            <Button type="button" onClick={search} disabled={loading || !query.trim()}>
              <Search />
              Search
            </Button>
          </div>
          <Button type="button" variant="outline" className="w-full" onClick={() => fileInputRef.current?.click()} disabled={loading}>
            <Upload />
            Upload my own photo
          </Button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) uploadImage(file);
            }}
            accept="image/*"
            className="hidden"
          />

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : results?.images.length ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                {results.images.map((image) => (
                  <button
                    key={image.id}
                    type="button"
                    className="aspect-square overflow-hidden rounded-xl bg-muted transition-opacity hover:opacity-90"
                    title={image.author ? `Photo: ${image.author}` : undefined}
                    onClick={() => {
                      onSelect(image.url);
                      setIsOpen(false);
                    }}
                  >
                    <img src={image.thumb} alt={image.alt} className="h-full w-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
              <p className="text-center text-xs text-muted-foreground">
                Photos from{" "}
                <a href={SOURCE_LINKS[results.source]} target="_blank" rel="noreferrer" className="underline">
                  {results.source}
                </a>
              </p>
            </>
          ) : (
            <div className="py-8 text-center">
              <ImageIcon className="mx-auto mb-2 h-10 w-10 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{message || "Search free photos by a word in English."}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
