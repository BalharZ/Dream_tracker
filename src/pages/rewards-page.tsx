import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/confirm-delete";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useForm } from "react-hook-form";
import { Reward } from "@shared/schema";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { usePlan } from "@/hooks/use-plan";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { Gift, Plus, Loader2, Pencil, Trash2, Library, Image as ImageIcon, X } from "lucide-react";
import { REWARD_IDEAS } from "@/data/reward-ideas";
import { ImageGallery } from "@/components/images/image-gallery";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from "@/components/ui/form";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function RewardCard({ reward, onClick }: { reward: Reward; onClick: () => void }) {
  const { toast } = useToast();

  const claimReward = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("rewards")
        .update({ available: reward.available - 1 })
        .eq("id", reward.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rewards"] });
      toast({
        title: "Reward Claimed!",
        description: "You've successfully claimed your reward.",
      });
    },
  });

  return (
    <Card className="flex flex-col overflow-hidden">
      <button
        type="button"
        className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-muted"
        onClick={onClick}
        aria-label={`Edit ${reward.name}`}
      >
        {reward.image ? (
          // Absolute: in the flow a tall photo would stretch the card (S94).
          <img src={reward.image} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <ImageIcon className="h-10 w-10 text-muted-foreground" />
        )}
        {/* Always visible: phones have no hover. */}
        <span className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-background/85 text-muted-foreground shadow-sm">
          <Pencil className="h-4 w-4" />
        </span>
        {reward.available > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-gold-foreground">
            ×{reward.available}
          </span>
        )}
      </button>
      <CardContent className="flex flex-1 flex-col justify-between gap-3 p-3 sm:p-4">
        <h3 className="break-words font-semibold leading-snug">{reward.name}</h3>
        {reward.available > 0 ? (
          <Button variant="gold" className="w-full" onClick={() => claimReward.mutate()} disabled={claimReward.isPending}>
            {claimReward.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Claim
          </Button>
        ) : (
          <p className="flex h-10 items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground">Not won yet</p>
        )}
      </CardContent>
    </Card>
  );
}

function BrowseRewardsDialog({ rewardCount }: { rewardCount: number }) {
  const { user } = useAuth();
  const { allowCreate } = usePlan();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const createReward = useMutation({
    mutationFn: async (values: { name: string; image: string }) => {
      const { error } = await supabase.from("rewards").insert({
        ...values,
        habit_chances: "{}",
        user_id: user!.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rewards"] });
      toast({
        title: "Reward Added",
        description: "The reward has been added to your collection.",
      });
    },
  });

  const categories = Object.keys(REWARD_IDEAS);
  const displayRewards = selectedCategory
    ? REWARD_IDEAS[selectedCategory]
    : categories.flatMap((c) => REWARD_IDEAS[c]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
          onClick={(e) => {
            if (!allowCreate("rewards", rewardCount)) e.preventDefault();
          }}
        >
          <Library className="h-4 w-4 mr-2" />
          Browse ideas
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reward ideas</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <Select
            value={selectedCategory || "all"}
            onValueChange={(value) =>
              setSelectedCategory(value === "all" ? null : value)
            }
          >
            <SelectTrigger>
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {displayRewards.map((reward, index) => (
              <button
                key={index}
                type="button"
                className="overflow-hidden rounded-2xl border bg-card text-left transition-shadow hover:ring-2 hover:ring-primary"
                onClick={() => {
                  createReward.mutate(reward);
                  setOpen(false);
                }}
              >
                <img src={reward.image} alt="" loading="lazy" className="aspect-[4/3] w-full bg-muted object-cover" />
                <span className="block p-3 text-sm font-semibold leading-snug">{reward.name}</span>
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddRewardForm({
  reward,
  onSuccess,
}: {
  reward?: Reward | null;
  onSuccess: () => void;
}) {
  const { user } = useAuth();
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const form = useForm({
    defaultValues: {
      name: reward?.name || "",
      image: reward?.image || "",
    },
  });

  const createReward = useMutation({
    mutationFn: async (values: { name: string; image: string }) => {
      if (reward) {
        const { error } = await supabase
          .from("rewards")
          .update({ name: values.name, image: values.image })
          .eq("id", reward.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("rewards").insert({
          ...values,
          habit_chances: "{}",
          user_id: user!.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rewards"] });
      form.reset();
      onSuccess();
    },
  });

  const deleteReward = useMutation({
    mutationFn: async () => {
      if (!reward) return;
      const { error } = await supabase.from("rewards").delete().eq("id", reward.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rewards"] });
      onSuccess();
    },
  });

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((data) => createReward.mutate(data))}
        className="space-y-4"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Reward Name</FormLabel>
              <FormControl>
                <Input placeholder="Enter the reward" {...field} />
              </FormControl>
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="image"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Reward Image</FormLabel>
              <div className="flex gap-2">
                <FormControl>
                  <Input
                    placeholder="Enter an image URL or select from gallery"
                    {...field}
                  />
                </FormControl>
                {field.value && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => form.setValue("image", "")}
                    title="Clear image"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setIsGalleryOpen(true)}
                >
                  <ImageIcon className="h-4 w-4" />
                </Button>
              </div>

              {field.value && (
                <div className="mt-2 w-full max-w-[240px] aspect-[4/3] relative rounded-xl overflow-hidden border bg-muted">
                  <img
                    src={field.value}
                    alt="Reward preview"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </div>
              )}

              <ImageGallery
                isOpen={isGalleryOpen}
                setIsOpen={setIsGalleryOpen}
                onSelect={(imageUrl) => form.setValue("image", imageUrl)}
              />
            </FormItem>
          )}
        />

        <div className="flex gap-2">
          <Button
            type="submit"
            className="flex-1"
            disabled={createReward.isPending}
          >
            {createReward.isPending && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            )}
            {reward ? "Update Reward" : "Create Reward"}
          </Button>

          {reward && (
            <ConfirmDelete title={`Delete “${reward.name}”?`} onConfirm={() => deleteReward.mutate()}>
              <Button type="button" variant="destructive" disabled={deleteReward.isPending} aria-label="Delete reward">
                <Trash2 className="h-4 w-4" />
              </Button>
            </ConfirmDelete>
          )}
        </div>
      </form>
    </Form>
  );
}

export default function RewardsPage() {
  const { user } = useAuth();
  const { allowCreate } = usePlan();
  const [open, setOpen] = useState(false);
  const [selectedReward, setSelectedReward] = useState<Reward | null>(null);

  const { data: rewards, isLoading } = useQuery({
    queryKey: ["rewards", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("rewards").select("*").eq("user_id", user!.id).order("available", { ascending: false }).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Reward[];
    },
    enabled: !!user,
  });

  if (isLoading) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Rewards" description="Treats your habits can win for you">
          <BrowseRewardsDialog rewardCount={rewards?.length || 0} />
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button
                variant="gold"
                onClick={(e) => {
                  setSelectedReward(null);
                  // Free plan: FREE_LIMITS.rewards rewards.
                  if (!allowCreate("rewards", rewards?.length || 0)) e.preventDefault();
                }}
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Reward
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{selectedReward ? "Edit Reward" : "Add New Reward"}</DialogTitle>
              </DialogHeader>
              <AddRewardForm
                reward={selectedReward}
                onSuccess={() => {
                  setOpen(false);
                  setSelectedReward(null);
                }}
              />
            </DialogContent>
          </Dialog>
      </PageHeader>

      {!rewards?.length && (
        <EmptyState icon={Gift} title="No rewards yet" text="Add something you'd enjoy, or browse ready-made ideas." />
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {rewards?.map((reward) => (
          <RewardCard
            key={reward.id}
            reward={reward}
            onClick={() => {
              setSelectedReward(reward);
              setOpen(true);
            }}
          />
        ))}
      </div>
    </div>
  );
}
