import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useForm } from "react-hook-form";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { Plus, Loader2, Trash2, ImageIcon, X } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormDescription } from "@/components/ui/form";
import { useState } from "react";
import { usePlan } from "@/hooks/use-plan";
import { ImageGallery } from "@/components/images/image-gallery";
import { DreamTile } from "@/components/dreams/dream-showcase";

type Dream = {
  id: number;
  user_id: string;
  name: string;
  image: string;
  positive_motivation: string | null;
  negative_motivation: string | null;
  // S72: the "opposite of the dream" picture, shown in reminders after a
  // week (month for monthly habits) with no progress. Needs S72 SQL.
  negative_image?: string | null;
  progress: number;
  created_at: string;
};

export default function DreamsPage() {
  const { user } = useAuth();
  const { allowCreate } = usePlan();
  const [open, setOpen] = useState(false);
  const [selectedDream, setSelectedDream] = useState<Dream | null>(null);
  const { data: dreams, isLoading } = useQuery({
    queryKey: ["dreams", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("dreams").select("*").eq("user_id", user!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Dream[];
    },
    enabled: !!user,
  });

  const deleteDream = useMutation({
    mutationFn: async (dreamId: number) => {
      const { error } = await supabase.from("dreams").delete().eq("id", dreamId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dreams", user?.id] });
      setOpen(false);
      setSelectedDream(null);
    },
  });

  if (isLoading) {
    return <div>Loading...</div>;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2">Dreams</h1>
          <p className="text-muted-foreground">
            Define your life dreams and track your progress
          </p>
        </div>

        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSelectedDream(null); }}>
          <DialogTrigger asChild>
            <Button
              onClick={(e) => {
                // S57: Free plan allows FREE_LIMITS.dreams dreams.
                if (!allowCreate("dreams", dreams?.length || 0)) e.preventDefault();
              }}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Dream
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{selectedDream ? "Edit Dream" : "Add New Dream"}</DialogTitle>
            </DialogHeader>
            <AddDreamForm
              dream={selectedDream}
              onSuccess={() => {
                setOpen(false);
                setSelectedDream(null);
              }}
              onDelete={selectedDream ? () => deleteDream.mutate(selectedDream.id) : undefined}
            />
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {dreams?.map((dream) => (
          <DreamTile
            key={dream.id}
            dream={dream}
            className="w-full"
            onClick={() => {
              setSelectedDream(dream);
              setOpen(true);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function AddDreamForm({ dream, onSuccess, onDelete }: { dream?: Dream | null; onSuccess: () => void; onDelete?: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const form = useForm({
    defaultValues: {
      name: dream?.name || "",
      image: dream?.image || "",
      positive_motivation: dream?.positive_motivation || "",
      negative_motivation: dream?.negative_motivation || "",
      negative_image: dream?.negative_image || "",
    },
  });

  const createDream = useMutation({
    mutationFn: async (raw: any) => {
      // Only send negative_image when it's set (or being cleared), so saving
      // a dream keeps working before the S72 column exists.
      const values = { ...raw };
      if (!values.negative_image && !dream?.negative_image) delete values.negative_image;
      if (dream) {
        const { error } = await supabase.from("dreams").update(values).eq("id", dream.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("dreams").insert({ ...values, user_id: user!.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dreams"] });
      queryClient.invalidateQueries({ queryKey: ["goals"] });
      form.reset();
      onSuccess();
    },
    onError: (error: any) => {
      toast({ variant: "destructive", title: "Couldn't save the dream", description: error.message });
    },
  });

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((data) => {
          createDream.mutate(data);
          return undefined;
        })}
        className="space-y-4"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Dream Name</FormLabel>
              <FormControl>
                <Input placeholder="Enter your dream" {...field} />
              </FormControl>
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="image"
          render={({ field }) => (
            <ImageField
              label="Dream Image"
              description="Select an image that represents your dream"
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />

        <FormField
          control={form.control}
          name="positive_motivation"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Positive Motivation</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="What will you gain by achieving this dream?"
                  {...field}
                />
              </FormControl>
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="negative_motivation"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Negative Motivation</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="What will you lose by not achieving this dream?"
                  {...field}
                />
              </FormControl>
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="negative_image"
          render={({ field }) => (
            <ImageField
              label="Negative Motivation Image"
              description="The opposite of your dream. Reminders show it, taking turns with the dream image, when a habit for this dream gets no progress for a week (a month for monthly habits)."
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />

        <div className="flex gap-2">
          <Button
            type="submit"
            className="flex-1"
            disabled={createDream.isPending}
          >
            {createDream.isPending && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            )}
            {dream ? "Update Dream" : "Create Dream"}
          </Button>

          {onDelete && (
            <ConfirmDelete
              title={`Delete “${dream?.name}”?`}
              description={"The dream is deleted for good. This can't be undone."}
              onConfirm={onDelete}
            >
              <Button type="button" variant="destructive" aria-label="Delete dream">
                <Trash2 className="h-4 w-4" />
              </Button>
            </ConfirmDelete>
          )}
        </div>
      </form>
    </Form>
  );
}

/** URL input + gallery picker + square preview, used for both dream images. */
function ImageField({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  return (
    <FormItem>
      <FormLabel>{label}</FormLabel>
      <div className="flex gap-2">
        <FormControl>
          <Input
            placeholder="Enter an image URL or select from gallery"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </FormControl>
        {value && (
          <Button type="button" variant="outline" size="icon" onClick={() => onChange("")} title="Clear image">
            <X className="h-4 w-4" />
          </Button>
        )}
        <Button type="button" variant="outline" size="icon" onClick={() => setIsGalleryOpen(true)}>
          <ImageIcon className="h-4 w-4" />
        </Button>
      </div>
      <FormDescription>{description}</FormDescription>

      {value && (
        <div className="mt-2">
          <div className="w-full max-w-[240px] aspect-square rounded-md overflow-hidden border bg-muted flex items-center justify-center">
            <img src={value} alt={`${label} preview`} className="w-full h-full object-contain" />
          </div>
        </div>
      )}

      <ImageGallery isOpen={isGalleryOpen} setIsOpen={setIsGalleryOpen} onSelect={onChange} />
    </FormItem>
  );
}
