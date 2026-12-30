import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { usePlan } from "@/hooks/use-plan";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { recomputeProgress } from "@/lib/progress";
import { formatPercent } from "@/lib/units";
import { UnitPicker } from "@/components/units/unit-picker";
import { Progress } from "@/components/ui/progress";
import { EmptyState, PageHeader, PageSkeleton } from "@/components/ui/page-header";
import { Plus, Loader2, Star, Target, Trash2, Pencil } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { useState, useEffect } from "react";

type Dream = { id: number; name: string; image: string; progress: number };
type Goal = {
  id: number; dream_id: number; parent_goal_id: number | null;
  name: string; image: string; progress: number; final_count: number; unit: string;
};

function GoalCard({ goal, dream, subgoals, onEdit, onDelete }: {
  goal: Goal; dream?: Dream; subgoals: Goal[];
  onEdit: (goal: Goal) => void; onDelete: (goal: Goal) => void;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-2">
          <button type="button" className="min-w-0 text-left" onClick={() => onEdit(goal)}>
            {dream && (
              <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Star className="h-3.5 w-3.5 shrink-0 fill-gold text-gold" />
                <span className="truncate">{dream.name}</span>
              </span>
            )}
            <h3 className="break-words text-lg font-semibold leading-snug">{goal.name}</h3>
          </button>
          <div className="-mr-2 -mt-1 flex shrink-0 items-center">
            <Button variant="ghost" size="icon" onClick={() => onEdit(goal)}
              className="h-9 w-9 text-muted-foreground hover:text-primary" title="Edit goal" aria-label={`Edit ${goal.name}`}>
              <Pencil className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => onDelete(goal)}
              className="h-9 w-9 text-muted-foreground hover:text-destructive" title="Delete goal" aria-label={`Delete ${goal.name}`}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="mt-4 flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold tabular-nums">{formatPercent(goal.progress)}%</span>
          {goal.final_count > 0 && (
            <span className="text-sm text-muted-foreground">of {goal.final_count} {goal.unit}</span>
          )}
        </div>
        <Progress value={goal.progress} className="mt-2" aria-label={`${goal.name} progress`} />
        {subgoals.length > 0 && (
          <ul className="mt-4 space-y-3 border-t pt-4" aria-label="Subgoals">
            {subgoals.map((subgoal) => (
              <li key={subgoal.id} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 break-words font-medium">{subgoal.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatPercent(subgoal.progress)}% of {subgoal.final_count} {subgoal.unit}
                  </span>
                </div>
                <Progress value={subgoal.progress} className="mt-1.5 h-1.5" aria-label={`${subgoal.name} progress`} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function GoalsPage() {
  const { user } = useAuth();
  const { allowCreate } = usePlan();
  const [open, setOpen] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);
  const { toast } = useToast();

  const { data: dreams } = useQuery({
    queryKey: ["dreams", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("dreams").select("id, name, image, progress").eq("user_id", user!.id);
      if (error) throw error;
      return data as Dream[];
    },
    enabled: !!user,
  });

  const { data: goals, isLoading } = useQuery({
    queryKey: ["goals", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("goals").select("*").eq("user_id", user!.id).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Goal[];
    },
    enabled: !!user,
  });

  const goalsByParent = goals?.reduce((acc, goal) => {
    const parentId = goal.parent_goal_id || 'root';
    acc[parentId] = acc[parentId] || [];
    acc[parentId].push(goal);
    return acc;
  }, {} as Record<string | number, Goal[]>) || {};

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [goalToDelete, setGoalToDelete] = useState<Goal | null>(null);

  const showDeleteConfirmation = (goal: Goal) => { setGoalToDelete(goal); setDeleteDialogOpen(true); };

  const deleteGoal = useMutation({
    mutationFn: async ({ goalId }: { goalId: number; keepProgress: boolean }) => {
      const { error } = await supabase.from("goals").delete().eq("id", goalId);
      if (error) throw error;
      await recomputeProgress(user!.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["goals"] });
      queryClient.invalidateQueries({ queryKey: ["dreams"] });
      queryClient.invalidateQueries({ queryKey: ["habits"] });
      setDeleteDialogOpen(false);
      setGoalToDelete(null);
      toast({ title: "Goal deleted", description: "The goal has been successfully deleted." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  if (isLoading) return <PageSkeleton />;

  return (
    <div className="space-y-5">
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Goal</DialogTitle>
            <DialogDescription>Are you sure you want to delete this goal?</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex sm:justify-between gap-4 mt-4">
            <Button variant="destructive" onClick={() => { if (goalToDelete) deleteGoal.mutate({ goalId: goalToDelete.id, keepProgress: false }); }}
              disabled={deleteGoal.isPending}>
              {deleteGoal.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Delete Goal
            </Button>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PageHeader title="Goals" description="The stops on the way to your dreams">
        <Dialog open={open} onOpenChange={(v) => { if (!v) setSelectedGoal(null); setOpen(v); }}>
          <DialogTrigger asChild>
            <Button
              variant="gold"
              onClick={(e) => {
                setSelectedGoal(null);
                // Free plan: FREE_LIMITS.goals top-level goals (subgoals don't count).
                if (!allowCreate("goals", goalsByParent["root"]?.length || 0)) e.preventDefault();
              }}
            >
              <Plus className="h-4 w-4 mr-2" />Add Goal
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{selectedGoal ? "Edit Goal" : "Add New Goal"}</DialogTitle></DialogHeader>
            <AddGoalForm dreams={dreams || []} goals={goals || []} goal={selectedGoal}
              onSuccess={() => { setOpen(false); setSelectedGoal(null); }} />
          </DialogContent>
        </Dialog>
      </PageHeader>

      {!goalsByParent["root"]?.length && (
        <EmptyState
          icon={Target}
          title="No goals yet"
          text={dreams?.length ? "Pick a dream and add the first thing you need to reach on the way." : "Add a dream first, then split it into goals here."}
        />
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {goalsByParent['root']?.map((goal) => (
          <GoalCard key={goal.id} goal={goal} subgoals={(goalsByParent[goal.id] || []).slice().sort((a, b) => a.id - b.id)}
            dream={dreams?.find((d) => d.id === goal.dream_id)}
            onEdit={(g) => { setSelectedGoal(g); setOpen(true); }} onDelete={showDeleteConfirmation} />
        ))}
      </div>
    </div>
  );
}

function AddGoalForm({ dreams, goals, goal, onSuccess }: {
  dreams: Dream[]; goals: Goal[]; goal?: Goal | null; onSuccess: () => void;
}) {
  const { user } = useAuth();
  // Subgoals inherit the unit from the parent goal, so no per-subgoal unit state.
  const [subgoals, setSubgoals] = useState<{ name: string; final_count: number | string; id?: number }[]>([]);

  useEffect(() => {
    if (goal) {
      const existing = goals
        .filter(g => g.parent_goal_id === goal.id)
        .sort((a, b) => a.id - b.id)
        .map(g => ({ name: g.name, final_count: g.final_count, id: g.id }));
      setSubgoals(existing);
    }
  }, [goal, goals]);

  const form = useForm({
    defaultValues: {
      name: goal?.name || "",
      dream_id: goal?.dream_id || (dreams[0]?.id || 0),
      image: goal?.image || "placeholder.jpg",
      final_count: (goal?.final_count ?? 100) as number | string,
      unit: goal?.unit || "",
    },
  });

  const hasSubgoals = subgoals.length > 0;
  const subgoalSum = subgoals.reduce((acc, sg) => acc + (parseFloat(String(sg.final_count)) || 0), 0);

  const createGoal = useMutation({
    mutationFn: async (values: any) => {
      const finalCount = hasSubgoals ? subgoalSum : (parseFloat(String(values.final_count)) || 0);

      let goalId: number;
      if (goal) {
        const { error } = await supabase.from("goals").update({
          name: values.name, dream_id: values.dream_id, image: values.image,
          final_count: finalCount, unit: values.unit,
        }).eq("id", goal.id);
        if (error) throw error;
        goalId = goal.id;
      } else {
        const { data, error } = await supabase.from("goals").insert({
          user_id: user!.id, name: values.name, dream_id: values.dream_id, image: values.image || "placeholder.jpg",
          final_count: finalCount, unit: values.unit,
        }).select().single();
        if (error) throw error;
        goalId = data.id;
      }

      // Sync subgoals for both create and edit: update existing by id, insert new, delete removed.
      const existingIds = goal ? goals.filter(g => g.parent_goal_id === goal.id).map(g => g.id) : [];
      const keptIds = subgoals.filter(sg => sg.id).map(sg => sg.id as number);
      const deletedIds = existingIds.filter(id => !keptIds.includes(id));

      for (const delId of deletedIds) {
        const { error } = await supabase.from("goals").delete().eq("id", delId);
        if (error) throw error;
      }

      for (const sg of subgoals) {
        if (!sg.name) continue;
        const sgFinal = parseFloat(String(sg.final_count)) || 0;
        if (sg.id) {
          const { error } = await supabase.from("goals").update({
            name: sg.name, dream_id: values.dream_id, final_count: sgFinal, unit: values.unit,
          }).eq("id", sg.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("goals").insert({
            user_id: user!.id, name: sg.name, dream_id: values.dream_id, parent_goal_id: goalId,
            image: "placeholder.jpg", final_count: sgFinal, unit: values.unit,
          });
          if (error) throw error;
        }
      }

      // Final counts / subgoal structure changed -> recompute the cascade.
      await recomputeProgress(user!.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["goals"] });
      queryClient.invalidateQueries({ queryKey: ["dreams"] });
      form.reset();
      setSubgoals([]);
      onSuccess();
    },
  });

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((data) => createGoal.mutate(data))} className="space-y-4">
        <FormField control={form.control} name="dream_id" render={({ field }) => (
          <FormItem>
            <FormLabel>Related Dream</FormLabel>
            <Select onValueChange={(v) => field.onChange(parseInt(v))} value={field.value?.toString()}>
              <FormControl><SelectTrigger><SelectValue placeholder="Select a dream" /></SelectTrigger></FormControl>
              <SelectContent>
                {dreams.map((d) => (<SelectItem key={d.id} value={d.id.toString()}>{d.name}</SelectItem>))}
              </SelectContent>
            </Select>
          </FormItem>
        )} />

        <FormField control={form.control} name="name" render={({ field }) => (
          <FormItem><FormLabel>Goal Name</FormLabel><FormControl><Input placeholder="Enter your goal" {...field} /></FormControl></FormItem>
        )} />

        <div className="grid grid-cols-2 gap-4">
          {hasSubgoals ? (
            <FormItem>
              <FormLabel>Final Count (100%)</FormLabel>
              <FormControl>
                <Input type="number" value={subgoalSum} disabled readOnly />
              </FormControl>
              <p className="text-xs text-muted-foreground">Auto-summed from subgoals</p>
            </FormItem>
          ) : (
            <FormField control={form.control} name="final_count" render={({ field }) => (
              <FormItem><FormLabel>Final Count (100%)</FormLabel><FormControl>
                <Input type="number" min="1" placeholder="e.g. 100" {...field}
                  onChange={(e) => field.onChange(e.target.value === '' ? '' : (parseFloat(e.target.value) || 0))} />
              </FormControl></FormItem>
            )} />
          )}
        </div>
        <FormField control={form.control} name="unit" render={({ field }) => (
          <FormItem>
            <FormLabel>Unit</FormLabel>
            <UnitPicker value={field.value || ""} onChange={field.onChange} countPlaceholder="e.g. books, days, push-ups" />
            <p className="text-xs text-muted-foreground">Habits linked to this goal can use any unit of the same kind (e.g. minutes for a goal in hours) — it's converted automatically.</p>
          </FormItem>
        )} />

        <div className="border rounded-md p-4 space-y-1 mt-4">
          <h3 className="text-sm font-medium mb-2">Subgoals</h3>
          {subgoals.map((sg, i) => (
            <div key={sg.id ?? `new-${i}`} className="grid grid-cols-12 gap-2 py-2 border-t items-center">
              <div className="col-span-5"><Input placeholder="Subgoal name" value={sg.name} onChange={(e) => { const n = [...subgoals]; n[i] = { ...n[i], name: e.target.value }; setSubgoals(n); }} /></div>
              <div className="col-span-3"><Input type="number" min="1" placeholder="Count" value={sg.final_count} onChange={(e) => { const n = [...subgoals]; n[i] = { ...n[i], final_count: e.target.value === '' ? '' : (parseFloat(e.target.value) || 0) }; setSubgoals(n); }} /></div>
              <div className="col-span-3 flex items-center px-1 text-sm text-muted-foreground truncate" title="Unit is inherited from the goal">{form.watch("unit") || "—"}</div>
              <div className="col-span-1 text-center"><Button type="button" variant="ghost" size="icon" onClick={() => { const n = [...subgoals]; n.splice(i, 1); setSubgoals(n); }} className="text-destructive h-8 w-8"><Trash2 className="h-4 w-4" /></Button></div>
            </div>
          ))}
          {subgoals.length === 0 && <div className="text-sm text-muted-foreground py-2">No subgoals added yet.</div>}
          {hasSubgoals && (
            <div className="flex justify-between items-center pt-3 mt-1 border-t text-sm font-medium">
              <span>Total (final count)</span>
              <span>{subgoalSum} {form.watch("unit")}</span>
            </div>
          )}
          <div className="pt-3">
            <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setSubgoals([...subgoals, { name: "", final_count: 100 }])}>
              <Plus className="h-4 w-4 mr-2" />Add Subgoal
            </Button>
          </div>
        </div>

        <Button type="submit" className="w-full" disabled={createGoal.isPending}>
          {createGoal.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {goal ? "Update Goal" : "Create Goal"}
        </Button>
      </form>
    </Form>
  );
}
