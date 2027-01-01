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
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { Plus, LayoutGrid, Loader2, Star, Trash2, ImageIcon, X } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormDescription } from "@/components/ui/form";
import { useState } from "react";
import { usePlan } from "@/hooks/use-plan";
import { ImageGallery } from "@/components/images/image-gallery";
import { DreamTile } from "@/components/dreams/dream-showcase";
import { Slider } from "@/components/ui/slider";
import { NumberStepper } from "@/components/ui/number-stepper";
import { MOTIVATION_DEFAULTS, motivationSettings, type MotivationMode } from "@/lib/local-notifications";
import { cn } from "@/lib/utils";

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
  // S80: reminder mix of positive / negative motivation. Needs S80 SQL.
  motivation_mode?: string | null;
  positive_share?: number | null;
  neglect_days?: number | null;
  progress: number;
  created_at: string;
};

// S97: square cards, or each card in the shape of its picture (masonry).
const LAYOUT_KEY = "dreams_layout";
const LAYOUTS = [
  { id: "squares", label: "Squares", Icon: LayoutGrid },
  { id: "whole", label: "Full images", Icon: ImageIcon },
] as const;
type Layout = (typeof LAYOUTS)[number]["id"];

export default function DreamsPage() {
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem(LAYOUT_KEY) === "whole" ? "whole" : "squares"));
  const chooseLayout = (id: Layout) => {
    setLayout(id);
    localStorage.setItem(LAYOUT_KEY, id);
  };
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
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Dreams" description="The places you want to reach">
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSelectedDream(null); }}>
          <DialogTrigger asChild>
            <Button
              variant="gold"
              onClick={(e) => {
                // S57: Free plan allows FREE_LIMITS.dreams dreams.
                if (!allowCreate("dreams", dreams?.length || 0)) e.preventDefault();
              }}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Dream
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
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
      </PageHeader>

      {!dreams?.length && (
        <EmptyState icon={Star} title="No dreams yet" text="Start with the big picture. What do you want in life?" />
      )}
      {!!dreams?.length && (
        <div className="ml-auto flex w-fit gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Layout">
          {LAYOUTS.map(({ id, label, Icon }) => (
            <Button
              key={id}
              size="sm"
              variant={layout === id ? "default" : "ghost"}
              aria-pressed={layout === id}
              onClick={() => chooseLayout(id)}
            >
              <Icon />
              {label}
            </Button>
          ))}
        </div>
      )}
      <div
        className={
          layout === "whole"
            ? "gap-4 sm:columns-2 lg:columns-3"
            : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        }
      >
        {dreams?.map((dream) => (
          <DreamTile
            key={dream.id}
            dream={dream}
            whole={layout === "whole"}
            className={cn("w-full sm:w-full", layout === "whole" && "mb-4 break-inside-avoid")}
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
  const settings = motivationSettings(dream);
  const form = useForm({
    defaultValues: {
      name: dream?.name || "",
      image: dream?.image || "",
      positive_motivation: dream?.positive_motivation || "",
      negative_motivation: dream?.negative_motivation || "",
      negative_image: dream?.negative_image || "",
      motivation_mode: settings.mode as MotivationMode,
      positive_share: settings.positiveShare,
      neglect_days: settings.neglectDays as number | string,
    },
  });

  const createDream = useMutation({
    mutationFn: async (raw: any) => {
      // Only send negative_image when it's set (or being cleared), so saving
      // a dream keeps working before the S72 column exists.
      const values = { ...raw };
      if (!values.negative_image && !dream?.negative_image) delete values.negative_image;
      // S80: same for the motivation settings — send them once the columns
      // exist (the loaded row has them) or when they differ from the defaults.
      values.neglect_days = Math.min(90, Math.max(1, Math.round(Number(values.neglect_days) || MOTIVATION_DEFAULTS.neglectDays)));
      const columnsExist = dream ? "motivation_mode" in dream : false;
      const isDefault =
        values.motivation_mode === MOTIVATION_DEFAULTS.mode &&
        values.positive_share === MOTIVATION_DEFAULTS.positiveShare &&
        values.neglect_days === MOTIVATION_DEFAULTS.neglectDays;
      if (!columnsExist && isDefault) {
        delete values.motivation_mode;
        delete values.positive_share;
        delete values.neglect_days;
      }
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
      const missing = /motivation_mode|positive_share|neglect_days/.test(error?.message || "");
      toast({
        variant: "destructive",
        title: "Couldn't save the dream",
        description: missing
          ? "The database isn't ready for the reminder settings yet (run S80_quit_habits_motivation.sql)."
          : error.message,
      });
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
              description="The opposite of your dream. Reminders show it instead of the dream image whenever they show the negative motivation (see below)."
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />

        <MotivationMixField form={form} />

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
            <img src={value} alt={`${label} preview`} className="w-full h-full object-cover" />
          </div>
        </div>
      )}

      <ImageGallery isOpen={isGalleryOpen} setIsOpen={setIsGalleryOpen} onSelect={onChange} />
    </FormItem>
  );
}

/**
 * S80: how reminders for this dream's habits mix the positive and the negative
 * motivation — on a schedule (negative only after N days without progress) or
 * at random with a chosen share of positive ones.
 */
function MotivationMixField({ form }: { form: any }) {
  const mode: MotivationMode = form.watch("motivation_mode");
  const share: number = form.watch("positive_share");
  const days = form.watch("neglect_days");
  const hasNegative = !!(form.watch("negative_motivation") || form.watch("negative_image"));
  const options: { value: MotivationMode; title: string; subtitle: string }[] = [
    { value: "scheduled", title: "When I slack off", subtitle: "Negative after days without progress" },
    { value: "random", title: "Random", subtitle: "Mix by a ratio you set" },
  ];
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div>
        <div className="text-sm font-medium">Reminders: positive vs negative</div>
        <p className="text-xs text-muted-foreground">
          Each reminder of a habit for this dream shows either the positive motivation with the dream
          image, or the negative motivation with the negative image.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2" role="radiogroup">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={mode === o.value}
            onClick={() => form.setValue("motivation_mode", o.value, { shouldDirty: true })}
            className={cn(
              "rounded-lg border-2 p-2 text-left transition-colors",
              mode === o.value ? "border-primary bg-primary/5" : "border-muted hover:border-primary/40",
            )}
          >
            <div className="text-sm font-semibold">{o.title}</div>
            <div className="text-xs text-muted-foreground">{o.subtitle}</div>
          </button>
        ))}
      </div>

      {mode === "random" ? (
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-medium">
            <span className="text-success">Positive {share}%</span>
            <span className="text-destructive">Negative {100 - share}%</span>
          </div>
          <Slider
            min={0}
            max={100}
            step={10}
            value={[share]}
            onValueChange={([v]) => form.setValue("positive_share", v, { shouldDirty: true })}
            aria-label="Share of positive reminders"
          />
          <p className="text-xs text-muted-foreground">
            100% = always positive, 0% = always negative. Each reminder is picked at random.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            <span>Negative after</span>
            <NumberStepper
              min={1}
              max={90}
              value={days}
              onChange={(v) => form.setValue("neglect_days", v, { shouldDirty: true })}
              className="w-36"
              inputClassName="h-9"
              aria-label="Days without progress before negative reminders"
            />
            <span>days</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Positive while you keep going. When a habit for this dream isn't filled in for{" "}
            {Number(days) || MOTIVATION_DEFAULTS.neglectDays} days in a row, its reminders turn negative
            every day until you log it again.
          </p>
        </div>
      )}

      {!hasNegative && (
        <p className="text-xs text-muted-foreground">
          No negative motivation or image yet — until you add one, reminders stay positive.
        </p>
      )}
    </div>
  );
}
